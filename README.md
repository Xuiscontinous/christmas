# 极光 · 献给你（Aurora Gift）

> 一棵会发光的圣诞树，为你一个人亮起。挥挥手，它化作星云；捏一捏，一张照片被捧到眼前。

这是一个送给「秦梦婷」的互动圣诞礼物页面：极光雪山下的一棵 3D 圣诞树，支持**手势识别**、**上传照片/照片回忆**、**拆一封写给她的信**、**背景音乐**，以及一键**保存画面**。

纯前端，无需构建，打开即玩。

---

## ✨ 功能

- **3D 极光夜景**：极光光帘、雪顶远山、松林剪影、月牙星空、飘雪。
- **松针圣诞树**：数万片松针铺成的树冠，带烘焙的方向光与自阴影；彩球、螺旋灯串、树顶星、树下礼物堆。
- **手势控制**（需摄像头，`localhost` 或 HTTPS）：握拳聚成树 / 张开手掌炸成星云并转动视角 / 捏合拉出一张照片。
- **照片回忆**：上传的照片会变成宝丽来相纸，绕树螺旋排布，底部带一行小字。
- **拆开信**：一键展开一封写好的私人祝福信。
- **背景音乐**：极光氛围乐；可静音、可换曲。
- **保存画面**：导出带标题的成品图。
- **手机/桌面自适应**。

## 🎮 操作

| 操作 | 效果 |
| --- | --- |
| 握拳 | 粒子聚合成圣诞树 |
| 张开手掌 | 炸裂成星云，左右移动手掌转动视角 |
| 捏合手指 | 随机捧一张照片到眼前 |
| 拖拽 / 滚轮 | 旋转视角 / 缩放 |
| `H` | 隐藏所有界面（截图、录屏用） |
| `T` / `S` | 树形 / 散开 |
| `D` | 显示手势识别数值（调试） |
| `Esc` | 关闭引导 / 信件 |

> 没有摄像头也能玩：鼠标拖拽、滚轮缩放，`T` / `S` 切换形态。

## 📁 目录结构

```
index.html          页面与各层 UI
css/style.css       样式（标题、底部控制坞、圆形成像、信件）
js/main.js          入口
js/scene.js         渲染器 / 相机 / 灯光 / 开场运镜 / 后期
js/backdrop.js      极光雪山背景（程序化绘制）
js/tree.js          圣诞树：松针、彩球、灯串、礼物、树顶星
js/particle.js      粒子行为（聚/散/聚焦）
js/photos.js        照片加载与宝丽来相框
js/gestures.js      MediaPipe 手势识别
js/audio.js         背景音乐
js/ui.js            界面交互（按钮、引导、信件、音乐开关）
js/capture.js       导出图片
js/effects.js       手势触发的粒子特效
js/magic.js         烟花 / 比心等彩蛋
assets/             背景图、背景音乐 night.m4a、分享图 og-image.png
images/             照片 + manifest.json（列出文件名即自动加载）
vendor/             three.js / mediapipe（本地自托管依赖）
models/             hand_landmarker.task 手势模型
```

## 🚀 本地预览

浏览器的摄像头只在安全上下文（`https://` 或 `localhost`）下可用，所以**不要直接双击 index.html**（ES 模块 + 摄像头都会被 `file://` 拦掉）。用本地服务器：

```bash
# 在项目目录里
python -m http.server 8000
# 然后打开 http://localhost:8000
```

或用 VS Code 的 Live Server 插件。

## 🌐 部署上线（发给她）

摄像头需要 HTTPS。任选其一，都是免费且自带 HTTPS：

**A. GitHub Pages**（仓库已带工作流 `.github/workflows/deploy-pages.yml`）
1. 推到 GitHub 仓库的 `main` 分支
2. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**
3. 之后每次 push 自动部署，链接形如 `https://你的用户名.github.io/仓库名/`

**B. Netlify Drop（最快，30 秒）**
1. 打开 https://app.netlify.com/drop
2. 把**整个项目文件夹**拖进去
3. 拿到 `https://xxx.netlify.app` 链接，直接发给她

**C. Vercel**
- 把项目推到 GitHub，在 https://vercel.com 里 Import 该仓库，一路默认即可。

> 部署后用自己的手机测一下摄像头是否弹出，再发给她。

## 🎨 快速自定义

- **改名字 / 标题**：`index.html` 里的 `<title>`、`<h1>`、信件文案、`js/capture.js` 的 `TITLE`。
- **改信的内容**：`index.html` 里 `#letter` 的 `.letter-body`。
- **换照片**：页面里点「选照片 / 选文件夹」，或把图片放进 `images/` 并在 `images/manifest.json` 列出文件名（参考 `manifest.example.json`）。
- **改配色/粒子量/画质**：`js/config.js`，或用 `?quality=high|medium|low` 强制画质档。
- **调手势灵敏度**：`js/config.js` 的 `gestures`，按 `D` 看实时数值。
- **换分享图 / 音乐**：替换 `assets/og-image.png`、`assets/night.m4a`。

## 📝 说明

本项目在 MIT 协议的开源项目基础上大幅改造而来，保留 `LICENSE` 作为衍生作品声明；界面、文案、场景与功能已按我们自己的方向重做。

祝你把这棵树，送到她心里。🎄

## 📦 离线 / 自托管

所有关键依赖都已放到本地，页面**不再依赖任何外部 CDN**，弱网或离线也能打开：

```
vendor/three/         three.js（含用到的 addons）
vendor/mediapipe/     手势识别库 vision_bundle.mjs + wasm
models/               hand_landmarker.task 手势模型
```

- 打开页面只从本站取文件，速度快、不易失败。
- 首次使用手势仍需要：**HTTPS 链接**（部署后自带）+ **点击允许摄像头** + 用系统浏览器打开（别用微信内置浏览器）。
