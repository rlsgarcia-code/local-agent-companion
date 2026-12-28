// Offline B26/B36 acceptance check. Usage: node scripts/qualify-media-batch.mjs <isolated run directory> [--video]
// Only use the disposable three-tone fixture. No provider, application database or external URLs.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, readdir, lstat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const video = process.argv[3] === "--video";
assert.ok(process.argv.length === 3 || (video && process.argv.length === 4));
const root = path.resolve(process.argv[2]);
const report = JSON.parse(await readFile(path.join(root, "report.json"), "utf8"));
const home = path.join(root, "profile", "personal");
const sha = value => createHash("sha256").update(value).digest("hex");
const sources = ["bjUHXm9TVqA", "xGXYFJmvIvk", "RNNj4j_5yAo"];
const { audit, before, after, reviews, samples, events, final } = report;
if (video) {
  assert.equal(report.config.rt, "deep");
  assert.equal(report.config.env, "media");
  assert.deepEqual(audit.dialogs.map(d => d.name), ["Pesquisar uma vez","Baixar vídeo"]);
  assert.deepEqual(final.partial, {available:2, skipped:1, playbackStarted:true});
  assert.equal(report.reuse.length, 2);
}
assert.deepEqual(audit.transfers, sources);
assert.deepEqual(audit.exits.map(([id, status]) => [id, status]), sources.map((id,i) => [id, i === 1 ? 101 : 0]));
assert.equal(audit.exits[1][2], 0);
assert.ok(audit.exits[0][2] > 0 && audit.exits[2][2] > 0);
assert.equal(events.filter(([name, state]) => name.includes("YouTube") && state === "complete").length, 3);
assert.deepEqual(audit.dialogs.map(d => d.valid), [true, true]);
assert.deepEqual(reviews.map(r => r.ok), [true, true]);
assert.equal(final.outcome, "blocked");
assert.ok(final.text.includes(sources[1]));
assert.deepEqual(await readdir(path.join(home,"staging")), []);
assert.equal(before.items.length, 2);
assert.deepEqual(after.items, before.items);

// Build the reference queue from decoded PCM, independently of filenames, titles and receipt order.
const files = await readdir(path.join(home,"media"));
assert.equal(files.length, 2);
const reference = [];
for (const name of files) {
  const file = path.join(home,"media",name);
  assert.match(name,/^[0-9a-f]{64}$/);
  const stat = await lstat(file);
  assert.ok(stat.isFile() && stat.size < 2e6);
  assert.equal(sha(await readFile(file)), name);
  const pcm = execFileSync("ffmpeg", ["-v","error","-nostdin","-protocol_whitelist","file","-i",file,
    "-ss","2","-t","2","-ac","1","-ar","48000","-f","s16le","pipe:1"], {timeout:10000});
  assert.equal(pcm.length, 192000);
  // Hysteresis rejects small oscillations around zero, including codec noise.
  let armed = false, cycles = 0;
  for (let i=0; i<pcm.length; i+=2) {
    const value = pcm.readInt16LE(i);
    if (value < -100) armed = true;
    if (armed && value > 100) { cycles++; armed = false; }
  }
  const streams = {};
  if (video) {
    const probe = JSON.parse(execFileSync("ffprobe", ["-v","error","-protocol_whitelist","file",
      "-format_whitelist","mov,mp4,m4a,3gp,3g2,mj2","-count_frames",
      "-show_entries","stream=codec_type,codec_name,width,height,duration,nb_read_frames",
      "-of","json",file], {timeout:10000,encoding:"utf8"}));
    assert.equal(probe.streams.length, 2);
    const picture = probe.streams.find(s => s.codec_type === "video");
    const sound = probe.streams.find(s => s.codec_type === "audio");
    assert.equal(picture.codec_name,"h264");
    assert.equal(sound.codec_name,"aac");
    assert.ok(picture.width > 0 && picture.height > 0 && Number(picture.nb_read_frames) > 0);
    assert.ok(Math.abs(picture.duration - sound.duration) < .15);
    Object.assign(streams,{picture,sound});
  }
  reference.push({ ...streams, file, id:sha("copy"+file), hz:cycles/2, digest:name, bytes:stat.size });
}
reference.sort((a,b) => a.hz - b.hz);
const ids = reference.map(r => r.id);
for (const [i,record] of reference.entries()) {
  // Exact source selection and calibration accuracy are separate observations.
  const advertisedHz = [880,1000][i];
  const accuracyPass = Math.abs(record.hz - advertisedHz) <= 1;
  console.error({ advertisedHz, measuredHz:record.hz, accuracyPass });
  Object.assign(record,{advertisedHz, accuracyPass});
  const item = before.items.find(item => item.id === record.id);
  if (video) {
    assert.equal(item.type,"video");
    assert.deepEqual(report.reuse.find(r => r.itemId === item.id),
      {itemId:item.id, sourceId:item.sourceId, duplicate:true, format:"video"});
  }
  assert.equal(item.mode,"copy");
  assert.equal(item.sourceId, "yt-"+sources[i*2]);
}
assert.deepEqual(before.queue.ids,ids);
assert.ok(before.queue.playing);
assert.deepEqual(after.queue.ids,ids);
assert.equal(after.queue.index,1);
assert.equal(after.queue.playing,false);
assert.deepEqual(final.refs.map(r => [r.operation,r.id]), [
  ["media_acquire",ids[0]],["media_acquire",ids[1]],["media_player.play",ids[0]]
]);
const transitions = samples.filter(([event]) => event !== "timeupdate");
assert.deepEqual(transitions.map(([event,,,src]) => [event,src.split("/").at(-1)]),
  ids.flatMap(id => [["playing",id],["ended",id]]));
for (const [event,t,duration] of transitions)
  assert.ok(event === "playing" ? t < 1 : t >= duration - .1);

// Separate local player. Play the exact same bytes muted, at normal speed, without network.
delete process.env.OPENAI_API_KEY;
const browser = await chromium.launch({channel:"chrome", chromiumSandbox:true, args:["--mute-audio"]});
try {
  const page = await browser.newPage({offline:true});
  for (const [i,r] of reference.entries()) {
    const data = (await readFile(r.file)).toString("base64");
    const player = await page.evaluate(async ({base64,video}) => {
      const audio = document.createElement(video ? "video" : "audio");
      document.body.replaceChildren(audio);
      audio.muted = true;
      const ended = new Promise((resolve,reject) => {
        audio.onended = () => resolve({duration:audio.currentTime,
          ...(video ? {width:audio.videoWidth,height:audio.videoHeight,
            frames:audio.getVideoPlaybackQuality().totalVideoFrames} : {})});
        audio.onerror = () => reject(Error("decode failed"));
        setTimeout(() => reject(Error("playback timeout")), 45000);
      });
      audio.src = "data:"+(video ? "video/mp4" : "audio/mpeg")+";base64,"+base64;
      await audio.play();
      return ended;
    }, {base64:data,video});
    r.duration = player.duration;
    if (video) {
      const expected = [r.picture.width,r.picture.height,Number(r.picture.nb_read_frames)];
      assert.deepEqual(transitions[i*2+1].slice(5,8),expected);
      assert.deepEqual([player.width,player.height,player.frames],expected);
      assert.ok(Math.abs(player.duration - Number(r.picture.duration)) < .15);
      r.chrome = player;
    }
    assert.ok(Math.abs(r.duration - transitions[i*2+1][1]) < .1);
  }
} finally { await browser.close(); }
console.log(JSON.stringify({ fixture:video ? "B36" : "B26", config:report.config, prompt:report.prompt,
  answerMs:report.elapsed, searches:3, audit, reviews,
  reference:reference.map(({file,id,...observation}) => observation),
  accuracyToleranceHz:1, accuracyPassed:reference.every(r => r.accuracyPass),
  companion: {transitions, after, final}, stagingEmpty:true }, null, 2));
