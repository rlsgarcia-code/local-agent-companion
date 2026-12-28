import assert from "node:assert/strict";
import test from "node:test";
import { audioEnvironment, checkHomebrew, describeAudio, releaseNumber, testedRelease } from "../desktop/media-diagnostics";
import { acquisitionFailure, downloadAudio, videoInventory } from "../desktop/audio-acquisition";

const inventory = "[debug] Optional libraries: other-0, yt_dlp_ejs-0.9.0, private-42\n[debug] JS runtimes: deno-2.9.10";
const codecs = "ffmpeg version 8.1.2 Copyright\n A....D libmp3lame    encoder";

test("audio releases compare as calendar dates including unpadded formula versions", () => {
  assert.equal(releaseNumber("2026.6.9"), releaseNumber("2026.06.09"));
  assert.ok(releaseNumber("2026.6.9")! < releaseNumber(testedRelease)!);
  assert.ok(releaseNumber("2028.02.29")! > releaseNumber("2027.12.31")!);
  for (const bad of [null, {}, "2026.02.29", "2026.00.12", "2025.12.32", "2025.12.0", "2026.12.12; cmd"]) {
    assert.equal(releaseNumber(bad), undefined);
  }
});

test("local inventory never leaks paths, environment, URLs or raw output", () => {
  const secret = "https://private.invalid/?token=secret /tmp/private";
  const info = describeAudio(testedRelease+"\n", inventory+"\n"+secret, codecs+"\n"+secret, "deno", true, true);
  assert.deepEqual(info.issues, []);
  assert.equal(info.blocked, false);
  assert.equal(info.js, "2.9.10");
  assert.equal(info.ejs, "0.9.0");
  assert.equal(info.ffmpeg, "8.1.2");
  assert.doesNotMatch(JSON.stringify(info), /private|secret|tmp/);
  assert.doesNotMatch(JSON.stringify(describeAudio(secret, secret, secret, "node", false, true)), /private|secret|tmp/);
  const env = audioEnvironment("/scratch");
  assert.equal(env.HOME, "/scratch");
  assert.deepEqual(Object.keys(env).sort(), ["HOME","LANG","PATH","PYTHONNOUSERSITE","PYTHONUTF8","TMPDIR"]);
});

test("old or unfamiliar versions warn without blocking, missing dependencies or encoder block", () => {
  const old = describeAudio("2026.06.09", inventory, codecs, "deno", true, true);
  assert.equal(old.blocked, false);
  assert.match(old.issues.join(" "), /anterior/);
  const flatpak = describeAudio("custom", inventory.replace("deno-2.9.10", "node-22.23.4"), codecs, "node", true, true);
  assert.equal(flatpak.js, "22.23.4");
  assert.equal(flatpak.blocked, false);
  assert.equal(flatpak.version, undefined);
  assert.equal(describeAudio(testedRelease, "", codecs, "node", true, true).blocked, false);
  assert.equal(describeAudio("", inventory, codecs, "deno", true, true).blocked, true);
  assert.equal(describeAudio(testedRelease, "", codecs, "deno", false, true).blocked, true);
  assert.equal(describeAudio(testedRelease, inventory, "--enable-libmp3lame", "deno", true, true).blocked, true);
  assert.match(acquisitionFailure("HTTP Error 403").message, /403.*Diagnóstico de mídia/);
  assert.equal(acquisitionFailure("HTTP Error 403").code, "restricted");
});

test("cancel before preflight performs no acquisition", async () => {
  const signal = AbortSignal.abort();
  await assert.rejects(downloadAudio("0123456789a", ".", signal, () => assert.fail()), { name: "AbortError" });
});

test("update check uses only the permitted Homebrew formula and fails safely offline", async () => {
  let calls = 0;
  const get: typeof fetch = async (url, options) => {
    calls++;
    assert.equal(url, "https://formulae.brew.sh/api/formula/yt-dlp.json");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.credentials, "omit");
    assert.ok(options?.signal);
    return Response.json({ name: "yt-dlp", versions: { stable: "2026.12.12" } });
  };
  await assert.rejects(checkHomebrew(["youtube.com"], get), /não permite/);
  assert.equal(calls, 0);
  assert.equal(await checkHomebrew(["formulae.brew.sh"], get), "2026.12.12");
  assert.equal(calls, 1);
  for (const detail of [{name:"other", versions:{stable:"2026.12.12"}}, {name:"yt-dlp",versions:{stable:"2026.12.12 && cmd"}}]) {
    await assert.rejects(checkHomebrew([], async () => Response.json(detail)), /Não foi possível/);
  }
  await assert.rejects(checkHomebrew([], async () => { throw Error("private token"); }),
    (err: Error) => !err.message.includes("private") && err.message.includes("Homebrew"));
});

test("MP4 remux requires the downloader, runtime and FFmpeg but not libmp3lame",()=>{
  const noMp3=describeAudio(testedRelease,inventory,"ffmpeg version 8.1.2","deno",true, true);
  assert.equal(noMp3.blocked,true);
  assert.equal(noMp3.videoBlocked,false);
  assert.equal(describeAudio(testedRelease,inventory,"","deno",true, true).videoBlocked,true);
  assert.equal(describeAudio(testedRelease,inventory,codecs,"deno",false, true).videoBlocked,true);
  assert.equal(describeAudio("",inventory,codecs,"deno",true, true).videoBlocked,true);
});

test("a missing video probe blocks only video acquisition", () => {
  const info = describeAudio(testedRelease, inventory, codecs, "deno", true, false);
  assert.equal(info.blocked, false);
  assert.equal(info.videoBlocked, true);
  assert.match(info.issues.join(" "), /FFprobe/);
});

test("MP4 inventory checks the actual packets, both codecs, video height and source limit", () => {
  const video = { codec_type:"video", codec_name:"h264", width:1280, height:720, nb_read_packets:"240", duration:"3600.000" };
  const audio = { codec_type:"audio", codec_name:"aac", nb_read_packets:"444", duration:"3599.96" };
  const inspect = (streams: unknown[], duration = "3600", source = true) =>
    videoInventory(JSON.stringify({ streams, format:{ duration } }), source);
  assert.deepEqual(inspect([audio,video]), {video:"240", audio:"444"});
  assert.throws(() => inspect([audio,video],"3600.1"), {code:"limit"});
  assert.throws(() => inspect([audio,{...video,duration:"3601"}]), {code:"limit"});
  assert.throws(() => inspect([audio,{...video,height:722}]), {code:"unavailable"});
  assert.throws(() => inspect([audio,{...video,codec_name:"mpeg4"}]), {code:"unavailable"});
  assert.throws(() => inspect([video,{...audio,codec_name:"mp3"}]), {code:"unavailable"});
  for (const broken of ["0",null,undefined,"-1","1x","2.5", "Infinity"])
    assert.throws(() => inspect([video,{...audio,nb_read_packets:broken}]), {code:"conversion"});
  for (const broken of ["0","NaN","-1","Infinity"])
    assert.throws(() => inspect([video,{...audio,duration:broken}]), {code:"conversion"});
  assert.throws(() => inspect([audio]), {code:"conversion"});
  assert.throws(() => inspect([video]), {code:"conversion"});
  assert.throws(() => inspect([video,audio,audio],"3600",false), {code:"conversion"});
  assert.throws(() => videoInventory("private/path",true), {code:"conversion"});
});
