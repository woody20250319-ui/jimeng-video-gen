#!/usr/bin/env node
/**
 * Seedance 2.0 视频生成脚本 v1.0
 * 基于火山方舟(ARK) doubao-seedance-2-0-260128 模型
 * 
 * 支持能力：
 *   - 文生视频（纯文字描述）
 *   - 图生视频（参考图片驱动）
 *   - 多图参考 + 参考视频 + 参考音频
 *   - 首尾帧控制（通过 reference_image）
 *   - 自动生成音频
 * 
 * 用法:
 *   node seedance.mjs generate --prompt "描述" 
 *   node seedance.mjs generate --prompt "描述" --images img1.jpg,img2.jpg
 *   node seedance.mjs generate --prompt "描述" --images img1.jpg,img2.jpg --video ref.mp4 --audio bgm.mp3
 *   node seedance.mjs generate --prompt "描述" --images img1.jpg --duration 10 --ratio 16:9 --save ./out.mp4
 * 
 * 环境变量: ARK_API_KEY
 */

import fs from "fs";
import path from "path";
import https from "https";
import { URL } from "url";

const ARK_API_KEY = process.env.ARK_API_KEY;
const MODEL = "doubao-seedance-2-0-260128";
const ENDPOINT = "https://ark.cn-beijing.volces.com";
const POLL_INTERVAL_MS = 5000;
const POLL_TIMEOUT_MS = 600000; // 10 minutes max

// ─── HTTP helpers ──────────────────────────────────────────────────────────────

function httpsRequest(method, urlPath, headers, body = null) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: "ark.cn-beijing.volces.com",
      path: urlPath,
      method,
      headers: { ...headers },
    };
    const req = https.request(opts, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve({ status: res.statusCode, body: data }));
    });
    req.on("error", reject);
    if (body) req.write(typeof body === "string" ? body : JSON.stringify(body));
    req.end();
  });
}

async function arkPost(urlPath, body) {
  const res = await httpsRequest("POST", urlPath, {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${ARK_API_KEY}`,
  }, body);
  return { status: res.status, data: JSON.parse(res.body) };
}

async function arkGet(urlPath) {
  const res = await httpsRequest("GET", urlPath, {
    "Authorization": `Bearer ${ARK_API_KEY}`,
  });
  return { status: res.status, data: JSON.parse(res.body) };
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const follow = (u) => {
      const mod = u.startsWith("https") ? https : require("http");
      mod.get(u, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return follow(res.headers.location);
        }
        res.pipe(file);
        file.on("finish", () => { file.close(); resolve(); });
      }).on("error", (err) => { fs.unlink(dest, () => {}); reject(err); });
    };
    follow(url);
  });
}

// ─── Image handling ────────────────────────────────────────────────────────────

function imageToDataUrl(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  const b64 = fs.readFileSync(filePath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function isUrl(str) {
  return str.startsWith("http://") || str.startsWith("https://");
}

// ─── Generate video ────────────────────────────────────────────────────────────

async function generate(args) {
  if (!ARK_API_KEY) {
    console.error("❌ 错误: 未设置环境变量 ARK_API_KEY");
    console.error("   export ARK_API_KEY=your-api-key");
    process.exit(1);
  }

  const prompt   = args.prompt;
  const images   = args.images ? args.images.split(",").map(s => s.trim()) : [];
  const video    = args.video || null;
  const audio    = args.audio || null;
  const duration = parseInt(args.duration || "6", 10);
  const ratio    = args.ratio || "16:9";
  const genAudio = args["no-audio"] !== "true";
  const watermark = args.watermark === "true";
  const savePath = args.save || "/tmp/seedance-output.mp4";

  if (!prompt) {
    console.error("❌ 错误: 需要提供 --prompt 参数");
    process.exit(1);
  }

  console.log("🎬 Seedance 2.0 视频生成");
  console.log(`   提示词: ${prompt.substring(0, 100)}${prompt.length > 100 ? "..." : ""}`);
  console.log(`   时长: ${duration}秒`);
  console.log(`   比例: ${ratio}`);
  console.log(`   参考图: ${images.length}张`);
  if (video) console.log(`   参考视频: ${video}`);
  if (audio) console.log(`   参考音频: ${audio}`);
  console.log(`   生成音频: ${genAudio ? "是" : "否"}`);

  // Build content array
  const content = [];

  // Text prompt (always first)
  content.push({ type: "text", text: prompt });

  // Reference images
  for (const img of images) {
    if (isUrl(img)) {
      content.push({ type: "image_url", image_url: { url: img }, role: "reference_image" });
    } else {
      // Local file → data URL
      const dataUrl = imageToDataUrl(img);
      content.push({ type: "image_url", image_url: { url: dataUrl }, role: "reference_image" });
    }
  }

  // Reference video
  if (video) {
    if (isUrl(video)) {
      content.push({ type: "video_url", video_url: { url: video }, role: "reference_video" });
    } else {
      console.error("❌ 参考视频仅支持URL，不支持本地文件");
      process.exit(1);
    }
  }

  // Reference audio
  if (audio) {
    if (isUrl(audio)) {
      content.push({ type: "audio_url", audio_url: { url: audio }, role: "reference_audio" });
    } else {
      console.error("❌ 参考音频仅支持URL，不支持本地文件");
      process.exit(1);
    }
  }

  // Submit task
  console.log("\n📤 提交任务...");
  const { status, data } = await arkPost("/api/v3/contents/generations/tasks", {
    model: MODEL,
    content,
    ratio,
    duration,
    generate_audio: genAudio,
    watermark,
  });

  if (data.error) {
    console.error(`❌ 提交失败: ${JSON.stringify(data.error)}`);
    process.exit(1);
  }

  const taskId = data.id;
  console.log(`   task_id: ${taskId}`);

  // Poll for result
  console.log("   等待生成中...");
  const startTime = Date.now();
  let dots = 0;

  while (Date.now() - startTime < POLL_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    dots++;
    process.stdout.write(".");

    const { data: pollData } = await arkGet(`/api/v3/contents/generations/tasks/${taskId}`);

    if (pollData.status === "succeeded" || pollData.status === "complete") {
      // Find video URL in content or output
      const output = pollData.content || pollData.output || pollData.choices || [];
      let videoUrl = null;
      
      // Try different response formats
      if (Array.isArray(output)) {
        for (const item of output) {
          if (item.type === "video_url" && item.video_url?.url) {
            videoUrl = item.video_url.url;
          } else if (item.url) {
            videoUrl = item.url;
          }
        }
      }
      if (!videoUrl && pollData.video_url) videoUrl = pollData.video_url;
      if (!videoUrl && typeof output === "string") videoUrl = output;

      console.log(`\n\n✅ 生成成功！`);
      if (videoUrl) {
        console.log(`   视频URL: ${videoUrl.substring(0, 120)}...`);
        console.log(`\n⬇️  下载视频 → ${savePath} ...`);
        await downloadFile(videoUrl, savePath);
        const stat = fs.statSync(savePath);
        console.log(`   ✅ 已保存: ${savePath} (${(stat.size / 1024 / 1024).toFixed(1)}MB)`);
      } else {
        console.log("   ⚠️  未能解析视频URL，完整响应：");
        console.log(JSON.stringify(pollData, null, 2).substring(0, 1000));
      }
      return;
    }

    if (pollData.status === "failed") {
      console.error(`\n❌ 生成失败: ${JSON.stringify(pollData.error || pollData)}`);
      process.exit(1);
    }
  }

  console.error(`\n❌ 超时（10分钟）`);
  console.log(`   可用 task_id 手动查询: ${taskId}`);
}

// ─── CLI ────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
if (args.length === 0) {
  console.log("Seedance 2.0 视频生成 - 用法:");
  console.log("  node seedance.mjs generate --prompt \"描述\" [options]");
  console.log("");
  console.log("选项:");
  console.log("  --images img1.jpg,img2.jpg  参考图片（本地路径或URL，逗号分隔）");
  console.log("  --video URL                 参考视频URL");
  console.log("  --audio URL                 参考音频URL");
  console.log("  --duration 5|6|10           视频时长（秒），默认6");
  console.log("  --ratio 16:9                视频比例，默认16:9");
  console.log("  --no-audio true             不生成音频");
  console.log("  --watermark true            添加水印");
  console.log("  --save ./output.mp4         保存路径");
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
