# 402-xmas

两只小鼠、一部像素手机和一封圣诞来信。点壁炉边的小鼠听对白，拿起手机认领名片、读信，或在八个奖项里投出自己的选择。

**[打开来信](https://wastonyuxxxxx.github.io/402-xmas/)　·　[试玩投票](https://wastonyuxxxxx.github.io/402-xmas/?mode=vote)　·　[已修问题和已知限制](KNOWN_ISSUES.md)**

<p align="center">
  <a href="https://wastonyuxxxxx.github.io/402-xmas/"><img src="docs/preview/talk.jpg" width="32%" alt="壁炉边的小鼠和跳舞的手机，薯熟说「你俩跳得还挺齐。」"></a>
  <a href="https://wastonyuxxxxx.github.io/402-xmas/"><img src="docs/preview/letter.jpg" width="32%" alt="像素手机里的圣诞来信，第一页写给小松果"></a>
  <a href="https://wastonyuxxxxx.github.io/402-xmas/?mode=vote"><img src="docs/preview/vote.jpg" width="32%" alt="投票第一题，今晚谁最会穿？"></a>
</p>

## 网页怎么玩

| 入口 | 玩法 |
| --- | --- |
| 来信 | 点小鼠，听完或点双箭头快进。点手机新建名片，选头像、保存。再点小鼠听引入，拿起手机读信。 |
| 投票 | 点手机选一张示例名片，点「是我」。听完对白后拿起手机，点选候选人或弃权。每次投完点小鼠继续。 |
| 壁炉 | 点空白处切换机位。左上角菜单可切换玩法、开关声音。认领名片后可从菜单切换身份、编辑自己的名片。「重置进度」会清空本标签页两种模式的数据。 |

打开来信后，菜单里的「重读来信」会从第一页开始。投票时可从菜单「回听本题」，结束后可「回听结束语」。切换身份会保留每张名片已提交的进度。

手机右侧的 ▲ / ▼ 整页翻动。投票时，数字键 1–8 定位到对应编号，0 定位到弃权，中央键确认。点候选人会直接提交。按右上角 × 放下手机。

网页是单人演示。两种模式各自使用当前标签页的会话存储。选照片时在浏览器内裁剪，只保存 48 × 48 的像素数据。投票只记录哪些题已答，不保存投给谁。刷新后重新认领同一张名片可以续玩。请使用虚构昵称和示例头像。

## 在本机模拟多人投票

使用 Node.js 22.13 或更高版本。运行服务只用 Node.js 内置模块。

~~~sh
npm start
~~~

1. 在同一台电脑上，用多个标签页打开终端显示的来宾地址，各自选一张名片。程序提供八位虚构来宾。
2. 单独打开终端给出的临时主持人链接，勾选首批奖项并开票。主持台可编辑名片、切换题目、查看统计和逐人明细。请勿分享该链接。
3. 关闭所有题目可暂停。结束整场投票后无法重开，清理数据须再次确认。按 Control + C 停止服务，内存数据库随之释放。

运行 `npm start -- --open` 可直接开放全部题目。服务只监听 `127.0.0.1:4173`，每次启动会重新生成凭据。演示使用自选身份，适合在本机复现流程。

## 修改和验证

- `dialogue.txt` 是对白、来信和题目的文本源。保留段落名、说话人、题号对应和选项标签。`{{name}}` 会替换成昵称。修改后运行 `node server/sync-dialogue.cjs` 同步内置副本。
- `index.html` 加载静态演示。`demo.js` 管理标签页状态，`icons.js` 提供节日像素头像。`room.js` 负责场景和声音，`game.js`、`notice.js` 和 `poll.js` 负责手机、来信和投票。
- `server/` 包含本机服务、主持台、SQLite 迁移和计票逻辑。仅本机多人页面加载 `cards.js` 与服务通信。测试中的主备线路由浏览器拦截并模拟。
- 静态页面可用任意本地 HTTP 服务器预览。例如在仓库根目录运行 `python3 -m http.server 4174 --bind 127.0.0.1`，浏览器打开 [本地演示](http://127.0.0.1:4174/)。

~~~sh
npm test
npm ci
npx playwright install webkit
npm run test:browser
~~~

`npm test` 使用 Node.js 自带的 SQLite 和模拟请求检查接口、重试、演示边界及文案。浏览器测试另需本机已安装 Google Chrome。测试使用虚构数据和内存数据库。

## 公开范围

当前源码使用演示数据，不含原活动的名片、头像包、作答记录、主持人凭据或云端配置。原活动部署与本机版本独立，历史提交仍按原样保留。详见[已知限制](KNOWN_ISSUES.md)。

字体授权见 [FONT-LICENSE.txt](assets/FONT-LICENSE.txt)。小鼠对白音效由 [ChoCho](https://woai.chocho.cc/) 导出采样制作。其他音视频素材的再分发授权尚未逐项核实，仓库未为这些素材授予额外许可。
