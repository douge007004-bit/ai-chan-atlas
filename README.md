# AI 娘图谱 (AI Girls Atlas)

面向中文开源与二次元社区的 **AI 娘交互式角色图谱**，按角色、谱系、画师与作品名浏览主流大模型、多模态工具与 AI 开发生态的拟人化角色档案、透明去背立绘、热门 CP 互动、表情包、AI 衍生文化、真人立体创作与同人漫画。

- 线上浏览地址：https://douge007004-bit.github.io/ai-chan-atlas/
- 项目源码与索引仓库：https://github.com/douge007004-bit/ai-chan-atlas

**[MIT 许可](LICENSE) 仅覆盖 douge007004-bit 编写的自主前端代码与维护脚本。** 仓库内的图像资源、角色设定、编目文本、品牌名称与生成的数据文件均不在 MIT 授权范围内，各自遵循原作者授权条款与权利边界。

## 当前收录规模

以下统计与 [data/characters.json](data/characters.json) 实时同步：

<!-- atlas-stats:start -->
| 分区 | 收录规模 | 说明 |
| --- | --- | --- |
| 角色图鉴 | **72** 组角色 / **376** 张不同图片 | 共 460 条档案记录，覆盖 13 个谱系，多角色共用图片在总数中只计一次 |
| 去背透明立绘 | **155** 张 | 角色档案使用的原生透明图与纯白底精修去背图，保留完整 Alpha 通道 |
| CP 互动 | **35** 组 | 热门双人同框、家族组合与社区联动档案 |
| 表情包 | **134** 组 / **172** 张 | 支持按关联角色与关键词快速筛选 |
| AI 衍生文化 | **20** 件 | 包括 FUMO 周边、桌宠、手办与角色空间 |
| 真人立体 | **12** 组 | 写实人像、Cosplay 与 3D 渲染作品 |
| 同人漫画 | **20** 部 / **286** 页 | 支持分话阅读、键盘翻页与阅读进度记忆 |
| AI 娘视频 | **34** 部 | 收录 ZipZipPipe 合集、番外与联合共创等精选 B 站视频，支持站内播放与按角色筛选 |
<!-- atlas-stats:end -->

## 核心浏览特性

- 在原设中心搜索「夜深人静」可以直接打开 Gemini 初设。用空格组合多个关键词，或用画师别名查找主页。点击分区名称跳到对应预览，「查看全部」会保留关键词并清除目标分区的旧筛选。
- 从搜索结果或立绘画廊打开大图，刷新可恢复当前作品和原图模式。已分夹作品取消收藏前会提示确认。在手机上对比多张图时，上下滑动可浏览各图，放大后可拖动图片。
- **以 ZipZipPipe 原设为中心的多维分类视图**：默认首屏进入「ZipZipPipe 原设中心」，汇总展示原设角色、粉丝里程碑贺图、系列视频与原画表情，并按画师来源、模型领域与作品大类清晰整理角色图鉴、CP 群像、AI 视频剧场、表情包、同人漫画与衍生立体。按 `/` 聚焦搜索框，在原设中心支持全站聚合实时检索。
- **去背悬浮立绘与出处直达**：单人透明立绘支持在角色档案中切换「去背透明 / 原图」，在大图预览中切换「透明悬浮 / 棋盘格」，并在作品下方直接跳转原作者发布页。
- **收藏、布局与漫画阅读记忆**：支持浏览器本地收藏筛选、标准与紧凑画廊切换、角色指定立绘深链分享，以及多页同人漫画的分话跳转、键盘方向键翻页与阅读页码自动保存。
- **纯静态零外部请求**：线上页面启用严格的 `Content-Security-Policy`（`default-src 'none'; img-src 'self' data:`），全部展示图像均由仓内 `assets_webp/` 提供高画质 WebP 与保留 Alpha 通道的透明立绘，浏览过程不自动请求第三方图床。

## 角色作品分类

「立绘画廊 → 高级筛选」可组合服装、构图、画面范围等条件。同一行选多项时，匹配其中一项即可。跨行筛选时需同时满足各行条件。单人三视图计作单人，双人构图不代表两位角色具有 CP 关系。

角色百科将画师原帖摘编、本站整理和社区解读分开展示。设计演变时间线可按发布月份或设计主题查看。日期取自所列作品原帖，可能晚于其他平台的首发。只有收录日期的作品保留在日期待考区。

在[角色图鉴](https://douge007004-bit.github.io/ai-chan-atlas/#tab=gallery)中选择大类，或从「全部细分」直接选择具体类型。卡片会显示该类作品的预览与数量。打开档案后可按绘制者继续筛选，用方向键浏览，复制分享链接可保留当前作品和档案筛选。

| 大类 | 细分 |
| --- | --- |
| 角色立绘 | 基础立绘、早期设定、模型分支、衍生造型、服装差分、节日换装、Q 版立绘 |
| 设定资料 | 三视图、人设与设定卡、服装设定 |
| 插画壁纸 | 场景插画、壁纸、海报与封面、头像与特写 |
| 群像贺图 | 双人同框、家族对照、多人群像、纪念贺图 |

图鉴上方的画师栏按角色原设分组，档案里的绘制者按具体作品署名筛选。一张图只计入一个细类，例如 Q 版三视图计入「三视图」。多人作品可出现在不同角色档案中，图鉴总数按文件去重。

## 架构说明与本地运行

本仓库采用纯静态前端架构，同时内置完整的本地维护、去背质检与增量构建脚本：

| 目录或文件 | 用途 |
| --- | --- |
| `index.html`、`styles.css`、`app.js` | 主站页面、响应式样式、路由状态与本地/线上双层图片回退逻辑 |
| `data/characters.json`、`data/characters.js` | 唯一可编辑角色与作品数据源，以及同步生成的离线脚本包 |
| `assets_webp/` | 线上静态部署使用的优化 WebP 资源（含 `images/`、`cutouts/` 与 `thumbs/`） |
| `cutout-check.html`、`cutout-check.css`、`cutout-check.js` | 去背透明立绘 Alpha 门禁质检台、画笔/魔棒精修器与本机收件箱面板 |
| `scripts/` | 本机回环服务、收件箱查重入库、AI 去背管线、缩略图同步、WebP 构建与测试脚本 |

### 克隆后本地预览与校验

仅浏览网页时可直接用浏览器打开 `index.html`（离线环境下通过本地服务或本机原图目录浏览效果最佳）。如需运行校验、测试或本机预览服务，请安装 Node.js 22 或更新的 LTS 版本后执行：

```sh
npm ci
npm test
npm run check
npm run serve
```

启动后在浏览器访问 `http://127.0.0.1:8765/`，或访问 `http://127.0.0.1:8765/cutout-check.html` 查看去背质检台。Windows 环境也可双击 `启动AI娘图谱.bat` 与 `停止AI娘图谱.bat`。本机服务仅绑定 `127.0.0.1` 回环地址；只需静态只读预览时可设置环境变量 `ATLAS_PREVIEW_ONLY=1`。

### 可选的自动去背环境

维护完整原图工作区时，可在项目根目录创建 `.venv-cutout` Python 虚拟环境并安装 [scripts/requirements-cutout.txt](scripts/requirements-cutout.txt)：

```powershell
python -m venv .venv-cutout
.venv-cutout\Scripts\python.exe -m pip install -r scripts/requirements-cutout.txt
```

去背管线严格限制在原生透明单人图（直接无损保留）与纯白底单人立绘（BiRefNet + PyMatting + 发丝封闭白洞清理），跳过三视图、壁纸、群像与有色场景图。对新增单图可运行 `.venv-cutout\Scripts\python.exe scripts\cutout_anime.py --only <文件名主干>` 进行增量处理。

## 画师署名与版权致谢规范

本站所有角色立绘、设定参考与同人作品均整理自公开社区，仅作**非商业社区归档、索引与交流展示**，各自遵循原作者的授权协议或版权声明：

- **核心画师与原创设定致谢**：
  - **ZipZipPipe**（[B站主页](https://space.bilibili.com/4168597) / [Pixiv](https://www.pixiv.net/users/18604994/artworks)）
  - **@甶丶**（[B站主页](https://space.bilibili.com/1758596086) / [fuzhu-ai-chan/ai-chan-designs](https://github.com/fuzhu-ai-chan/ai-chan-designs)，角色立绘、家族差分及南北阁、Hermes、Nano Banana、可灵、ACE Music 五份设定摘编遵循 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)，本站进行了统一命名、去背与 WebP 缩略转换并保留署名与原链接）
  - **上善无形**（DeepSeek 鲸鱼娘原型设计，遵循 CC BY-NC-SA 4.0）、**极光StarrySkye**、**InEEdMorETokEn**、**稗田Akyuu**、**Cirnumia**、豆包官方等创作者。
- **开源社区整理与参考项目致谢**：[shuaizenge/ai-girls](https://github.com/shuaizenge/ai-girls)、[JAdpp/dsh-whale-galgame](https://github.com/JAdpp/dsh-whale-galgame)、[saya-ch/model-muses](https://github.com/saya-ch/model-muses)、[lmy414/ai-chan-sheets](https://github.com/lmy414/ai-chan-sheets)、[lmy414/ai-girl-stickers](https://github.com/lmy414/ai-girl-stickers)、[ObeyYourHeart/ai-girl-fumo](https://github.com/ObeyYourHeart/ai-girl-fumo)、[larcgpt/ai-model-musume](https://github.com/larcgpt/ai-model-musume)、[lshhhhhhh/ai-school-op](https://github.com/lshhhhhhh/ai-school-op)。
- **使用边界与反馈渠道**：每条角色变体与作品记录均在 `data/characters.json` 及网页界面中标注创作者与原始出处链接（`sourceUrl`）。请勿将站内图像、角色设计或衍生素材用于任何商业用途。如您是作品原作者，希望修正署名、更新链接或申请下架相关作品，欢迎在 [GitHub Issues](https://github.com/douge007004-bit/ai-chan-atlas/issues) 提交说明，我们将第一时间响应处理。
