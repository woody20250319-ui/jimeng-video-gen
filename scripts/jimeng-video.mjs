#!/usr/bin/env node
/**
 * 即梦 AI 视频生成脚本 v1.0
 * 基于火山引擎即梦 AI 视频生成 3.0Pro API（异步接口）
 * 
 * 用法:
 *   node jimeng-video.mjs generate --prompt "猫咪奔跑" --image ./first-frame.jpg
 *   node jimeng-video.mjs generate --prompt "文生视频测试" --ratio 16:9
 *   node jimeng-video.mjs generate --prompt "建筑改造" --image ./old.jpg --duration 10 --save ./output.mp4
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import https from "https";
import { URL } from "url";

// ─── 配置 ────────────────────────────────────────────────────────────────────

const ENDPOINT  = "https://visual.volcengineapi.com";
const HOST      = "visual.volcengineapi.com";
const REGION    = "cn-north-1";
const SERVICE   = "cv";
const REQ_KEY   = "jimeng_ti2v_v30_pro";
const VERSION   = "2022-08-31";

const ACCESS_KEY = process.env.JIMENG_ACCESS_KEY;
const SECRET_KEY = process.env.JIMENG_SECRET_KEY;

// 任务状态轮询配置
const POLL_INTERVAL_MS = 3000;   // 每 3 秒查询一次
const POLL_TIMEOUT_MS  = 300000; // 最多等 5 分钟

// ─── 签名算法（火山引擎 V4 HMAC-SHA256）────────────────────────────────────

function hmac(key, data, encoding = undefined) {
  return crypto.createHmac("sha256", key).update(data).digest(encoding);
}

function sha256hex(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function buildSignedRequest(action, bodyObj) {
  const body    = JSON.stringify(bodyObj);
  const now     = new Date();
  const xDate   = now.toISOString().replace(/[:\-]|\.\d{3}/g, "");
  const datestamp = xDate.slice(0, 8);

  const queryStr = `Action=${action}&Version=${VERSION}`;
  const payloadHash  = sha256hex(body);
  const contentType  = "application/json";

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${HOST}\n` +
    `x-content-sha256:${payloadHash}\n` +
    `x-date:${xDate}\n`;

  const signedHeaders = "content-type;host;x-content-sha256;x-date";

  const canonicalRequest = [
    "POST", "/", queryStr,
    canonicalHeaders, signedHeaders, payloadHash,
  ].join("\n");

  const credentialScope = `${datestamp}/${REGION}/${SERVICE}/request`;
  const stringToSign = [
    "HMAC-SHA256", xDate, credentialScope, sha256hex(canonicalRequest),
  ].join("\n");

  const kDate    = hmac(SECRET_KEY, datestamp);
  const kRegion  = hmac(kDate, REGION);
  const kService = hmac(kRegion, SERVICE);
  const kSigning = hmac(kService, "request");
  const signature = hmac(kSigning, stringToSign, "hex");

  return {
    url: `${ENDPOINT}?${queryStr}`,
    headers: {
      "Content-Type":    contentType,
      "X-Date":          xDate,
      "X-Content-Sha256": payloadHash,
      "Authorization":   `HMAC-SHA256 Credential=${ACCESS_KEY}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body,
  };
}

// ─── HTTP POST ────────────────────────────────────────────────────────────────

function httpPost(url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method: "POST",
        headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve({ status: res.statusCode, body: data }));
      }
    );
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

// ─── 下载文件 ──────────────────────────────────────────────────────────────────

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return downloadFile(res.headers.location, dest).then(resolve).catch(reject);
      }
      res.pipe(file);
      file.on("finish", () => { file.close(); resolve(); });
    }).on("error", (err) => { fs.unlink(dest, () => {}); reject(err); });
  });
}

// ─── 生成视频 ──────────────────────────────────────────────────────────────────

async function generate(args) {
  if (!ACCESS_KEY || !SECRET_KEY) {
    console.error("❌ 错误: 未设置环境变量 JIMENG_ACCESS_KEY 或 JIMENG_SECRET_KEY");
    process.exit(1);
  }

  const prompt    = args.prompt;
  const imagePath = args.image;
  const imageUrl  = args["image-url"];
  const duration  = parseInt(args.duration || "5", 10);
  const ratio     = args.ratio || "16:9";
  const seed      = parseInt(args.seed || "-1", 10);
  const savePath  = args.save || "/tmp/jimeng-video-output.mp4";

  if (!prompt && !imagePath && !imageUrl) {
    console.error("❌ 错误: 需要提供 --prompt 或 --image 参数");
    process.exit(1);
  }

  // frames: 24 * n + 1, so 5s = 121, 10s = 241
  const frames = duration === 10 ? 241 : 121;

  console.log("🎬 即梦视频3.0Pro 生成");
  console.log(`   提示词: ${prompt || "(无)"}`);
  console.log(`   时长: ${duration}秒 (${frames}帧)`);
  console.log(`   比例: ${ratio}`);
  if (imagePath || imageUrl) console.log(`   首帧图: ${imagePath || imageUrl}`);

  // Build request body
  const body = {
    req_key: REQ_KEY,
    prompt: prompt || "",
    frames,
    aspect_ratio: ratio,
  };

  if (seed >= 0) body.seed = seed;

  // Add first frame image
  if (imagePath) {
    const imgData = fs.readFileSync(imagePath);
    const b64 = imgData.toString("base64");
    if (b64.length > 4.7 * 1024 * 1024 * 1.37) {
      console.error("❌ 错误: 图片文件超过4.7MB限制");
      process.exit(1);
    }
    body.binary_data_base64 = [b64];
  } else if (imageUrl) {
    body.image_urls = [imageUrl];
  }

  // Submit task
  console.log("\n📤 提交任务...");
  const { url, headers, body: bodyStr } = buildSignedRequest("CVSync2AsyncSubmitTask", body);
  const submitRes = await httpPost(url, headers, bodyStr);
  const submitData = JSON.parse(submitRes.body);

  if (submitData.code !== 10000) {
    console.error(`❌ 提交失败: HTTP ${submitRes.status}: ${submitRes.body}`);
    process.exit(1);
  }

  const taskId = submitData.data.task_id;
  console.log(`   task_id: ${taskId}`);

  // Poll for result
  console.log("   等待生成中...");
  const startTime = Date.now();
  let dotCount = 0;

  while (Date.now() - startTime < POLL_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    dotCount++;
    process.stdout.write(dotCount % 10 === 0 ? "." : "");

    const { url: qUrl, headers: qH, body: qB } = buildSignedRequest("CVSync2AsyncGetResult", {
      req_key: REQ_KEY,
      task_id: taskId,
    });
    const pollRes = await httpPost(qUrl, qH, qB);
    const pollData = JSON.parse(pollRes.body);

    if (pollData.code !== 10000) {
      console.error(`\n❌ 查询失败: ${pollRes.body}`);
      process.exit(1);
    }

    const status = pollData.data.status;

    if (status === "done") {
      const videoUrl = pollData.data.video_url;
      console.log(`\n\n✅ 生成成功！`);
      console.log(`   视频URL: ${videoUrl}`);

      // Download
      console.log(`\n⬇️  下载视频 → ${savePath} ...`);
      await downloadFile(videoUrl, savePath);
      const stat = fs.statSync(savePath);
      console.log(`   ✅ 已保存: ${savePath} (${(stat.size / 1024 / 1024).toFixed(1)}MB)`);
      return;
    }

    if (status === "not_found") {
      console.error("\n❌ 任务未找到"); process.exit(1);
    }
    if (status === "expired") {
      console.error("\n❌ 任务已过期"); process.exit(1);
    }
  }

  console.error("\n❌ 超时（5分钟）");
  console.log(`   可用 task_id 手动查询: ${taskId}`);
}

// ─── CLI ────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
if (args.length === 0) {
  console.log("即梦视频3.0Pro - 用法:");
  console.log("  node jimeng-video.mjs generate --prompt \"描述\" [--image 首帧图] [--duration 5|10] [--ratio 16:9] [--seed -1] [--save 输出路径]");
  process.exit(0);
}

const parsed = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith("--")) {
    parsed[args[i].slice(2)] = args[i + 1];
    i++;
  }
}

const command = args[0];
if (command === "generate") {
  generate(parsed);
} else {
  console.error(`未知命令: ${command}`);
  process.exit(1);
}
