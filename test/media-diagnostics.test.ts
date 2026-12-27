import assert from "node:assert/strict";
import test from "node:test";
import { audioEnvironment, checkHomebrew, describeAudio, releaseNumber, testedRelease } from "../desktop/media-diagnostics";
import { acquisitionFailure, downloadAudio } from "../desktop/audio-acquisition";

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
  const info = describeAudio(testedRelease+"\n", inventory+"\n"+secret, codecs+"\n"+secret, "deno", true);
  assert.deepEqual(info.issues, []);
  assert.equal(info.blocked, false);
  assert.equal(info.js, "2.9.10");
  assert.equal(info.ejs, "0.9.0");
  assert.equal(info.ffmpeg, "8.1.2");
  assert.doesNotMatch(JSON.stringify(info), /private|secret|tmp/);
  assert.doesNotMatch(JSON.stringify(describeAudio(secret, secret, secret, "node", false)), /private|secret|tmp/);
  const env = audioEnvironment("/scratch");
  assert.equal(env.HOME, "/scratch");
  assert.deepEqual(Object.keys(env).sort(), ["HOME","LANG","PATH","PYTHONNOUSERSITE","PYTHONUTF8","TMPDIR"]);
});

test("old or unfamiliar versions warn without blocking, missing dependencies or encoder block", () => {
  const old = describeAudio("2026.06.09", inventory, codecs, "deno", true);
  assert.equal(old.blocked, false);
  assert.match(old.issues.join(" "), /anterior/);
  const flatpak = describeAudio("custom", inventory.replace("deno-2.9.10", "node-22.23.4"), codecs, "node", true);
  assert.equal(flatpak.js, "22.23.4");
  assert.equal(flatpak.blocked, false);
  assert.equal(flatpak.version, undefined);
  assert.equal(describeAudio(testedRelease, "", codecs, "node", true).blocked, false);
  assert.equal(describeAudio("", inventory, codecs, "deno", true).blocked, true);
  assert.equal(describeAudio(testedRelease, "", codecs, "deno", false).blocked, true);
  assert.equal(describeAudio(testedRelease, inventory, "--enable-libmp3lame", "deno", true).blocked, true);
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
  const noMp3=describeAudio(testedRelease,inventory,"ffmpeg version 8.1.2","deno",true);
  assert.equal(noMp3.blocked,true);
  assert.equal(noMp3.videoBlocked,false);
  assert.equal(describeAudio(testedRelease,inventory,"","deno",true).videoBlocked,true);
  assert.equal(describeAudio(testedRelease,inventory,codecs,"deno",false).videoBlocked,true);
  assert.equal(describeAudio("",inventory,codecs,"deno",true).videoBlocked,true);
});
