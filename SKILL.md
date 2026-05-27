---
name: jimeng-video
description: >
  即梦 AI 视频生成技能。支持两个模型：
  
  1. 即梦视频3.0Pro（jimeng_ti2v_v30_pro）—— 图生视频/文生视频，5秒/10秒
  2. Seedance 2.0（doubao-seedance-2-0-260128）—— 多图参考+参考视频+参考音频，更高质量
  
  触发场景：
  - "用即梦生成一段视频：..."
  - "把这张图生成5秒视频"
  - "用Seedance生成视频，首帧用这张图"
  - "生成视频，参考这张图和这段音频"
  - "用多张参考图生成视频"
  
  环境变量：
  - 即梦视频3.0Pro: JIMENG_ACCESS_KEY + JIMENG_SECRET_KEY
  - Seedance 2.0: ARK_API_KEY
  API 详情见 references/api.md。
metadata:
  openclaw:
    emoji: "🎬"
    requires:
      bins:
        - node
      env:
        - JIMENG_ACCESS_KEY
        - JIMENG_SECRET_KEY
    primaryEnv: JIMENG_ACCESS_KEY
---

# 即梦 AI 视频生成

支持两个视频生成模型：

## 模型一：即梦视频 3.0Pro

> req_key: `jimeng_ti2v_v30_pro`
> 脚本: `scripts/jimeng-video.mjs`

### 快速使用

```bash
# 图生视频（首帧驱动，5秒）
node {baseDir}/scripts/jimeng-video.mjs generate --prompt "猫咪奔跑" --image ./first-frame.jpg

# 图生视频（10秒）
node {baseDir}/scripts/jimeng-video.mjs generate --prompt "建筑改造" --image ./old.jpg --duration 10

# 文生视频（无首帧图）
node {baseDir}/scripts/jimeng-video.mjs generate --prompt "赛博朋克城市夜景"

# 指定比例（仅文生视频生效）
node {baseDir}/scripts/jimeng-video.mjs generate --prompt "山水画" --ratio 16:9
```

### 参数

| 参数 | 说明 |
|------|------|
| `--prompt` | 视频描述（必选），建议400字以内 |
| `--image` | 首帧图片本地路径（JPEG/PNG，≤4.7MB） |
| `--image-url` | 首帧图片URL（与--image二选一） |
| `--duration` | 时长：5 或 10（秒），默认 5 |
| `--ratio` | 比例：16:9/4:3/1:1/3:4/9:16/21:9，默认 16:9 |
| `--seed` | 随机种子（可复现），默认 -1 |
| `--save` | 保存路径，默认 /tmp/jimeng-video-output.mp4 |

### 特点
- 仅支持首帧驱动（不支持尾帧）
- 生成速度快（1-3分钟）
- 适合快速测试和短片段

---

## 模型二：Seedance 2.0（推荐）

> model: `doubao-seedance-2-0-260128`
> 脚本: `scripts/seedance.mjs`
> 环境变量: `ARK_API_KEY`

### 快速使用

```bash
# 文生视频
node {baseDir}/scripts/seedance.mjs generate --prompt "猫咪在草地上奔跑"

# 图生视频（单张参考图）
node {baseDir}/scripts/seedance.mjs generate --prompt "老旧厂房逐渐焕新改造" --images ./old-factory.jpg

# 多图参考（首帧+尾帧）
node {baseDir}/scripts/seedance.mjs generate --prompt "从图片1过渡到图片2" --images ./frame1.jpg,./frame2.jpg

# 图生视频 + 参考视频 + 参考音频
node {baseDir}/scripts/seedance.mjs generate --prompt "果茶广告" --images ./tea.jpg --video https://xxx/ref.mp4 --audio https://xxx/bgm.mp3

# 指定时长和比例
node {baseDir}/scripts/seedance.mjs generate --prompt "描述" --images ./img.jpg --duration 10 --ratio 16:9 --save ./output.mp4

# 不生成音频
node {baseDir}/scripts/seedance.mjs generate --prompt "描述" --no-audio true
```

### 参数

| 参数 | 说明 |
|------|------|
| `--prompt` | 视频描述（必选），详细描述场景、镜头运动、时间线 |
| `--images` | 参考图片，逗号分隔（本地路径或URL，支持多张） |
| `--video` | 参考视频URL |
| `--audio` | 参考音频URL |
| `--duration` | 时长（秒），默认 6 |
| `--ratio` | 比例：16:9/4:3/1:1/3:4/9:16/21:9，默认 16:9 |
| `--no-audio` | 设为 true 不生成音频，默认生成 |
| `--watermark` | 设为 true 添加水印，默认无 |
| `--save` | 保存路径，默认 /tmp/seedance-output.mp4 |

### Prompt 技巧

Seedance 2.0 支持非常详细的prompt，可以描述：
- **时间线**：「首帧...，2-4秒...，4-6秒...，尾帧...」
- **镜头运动**：「第一视角」「鸟瞰延时摄影」「推镜头」「快速切镜」
- **声音描述**：「背景音：xxx」「轻快鼓点」「女生音色」
- **首尾帧控制**：在prompt中引用「图片1」「图片2」，配合 --images 参数

### 特点
- 支持多张参考图（首尾帧控制）
- 支持参考视频（镜头风格迁移）
- 支持参考音频（背景音乐）
- 自动生成音频
- 质量更高，但生成时间更长（3-10分钟）
- 适合最终成品视频

---

## 选型建议

| 场景 | 推荐模型 | 原因 |
|------|---------|------|
| 快速测试/预览 | 即梦3.0Pro | 速度快（1-3分钟） |
| 单首帧驱动 | 即梦3.0Pro | 简单直接 |
| 多图/首尾帧控制 | Seedance 2.0 | 支持多参考图 |
| 需要音频 | Seedance 2.0 | 自动生成音频 |
| 高质量成品 | Seedance 2.0 | 效果更好 |
| 参考视频风格迁移 | Seedance 2.0 | 唯一支持 |

## 注意事项

- **并发限制**：即梦3.0Pro同时只能1个任务；Seedance 2.0同理
- **视频URL有效期**：即梦3.0Pro为1小时，需及时下载
- **内容审核**：敏感内容会被拦截，修改prompt或图片后重试
- **图片大小**：即梦3.0Pro ≤4.7MB；Seedance 2.0 本地图片会自动转base64
- **费用**：两个模型分别计费，Seedance 2.0 单价更高

## API 详情

见 [references/api.md](references/api.md)
