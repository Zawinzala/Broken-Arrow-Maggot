# Broken Arrow Maggot Index · 断箭蛆指数

[单人分析](https://zawinzala.github.io/Broken-Arrow-Maggot/) · [批量查询](https://zawinzala.github.io/Broken-Arrow-Maggot/batch.html) · [桌面日志工具](https://github.com/Zawinzala/brokenarrow-log-maggot)

输入游戏内数字 ID、Steam64 或昵称查询玩家。同名时可以从搜索结果中选择。只有比赛 ID 时，可从该战报的双方阵容打开玩家分析。批量页支持手动添加卡片和原有的截图识别，刷新时使用相同的评分口径。浏览器会保存查询历史和批量卡片。

## 评分口径

与 [BAX](https://github.com/JohnJinHM/BAX) 一致，取最近 12 场目标玩家有实际 Elo 变动的真人 5v5 排位。队内贡献为击毁价值减战损价值，再加上占点数乘以 1000。贡献相同的玩家取并列名次的平均值，再用 12 场的平均名次换算成 1–10 分。未满 12 场时仍可看已取得的对局。若暂时无法确认较新的战报是否符合条件，页面显示已取得的样本并暂缓评分。

战报详情包括 Elo、胜负或平局、击毁、战损、占点、补给与单位统计。单位出场次数按原始出兵玩家归属，转交后只计一次。旧批量卡片保留玩家身份，刷新后使用 BAX 口径重新计算。

首页分别显示这些对局中累计击毁价值、战损价值和出兵花费最高的单位型号。出兵花费包含后来回收的单位。分数优先使用公开回放的单位价格与击毁事件。缺回放时，战损和花费可以按目录基础价格估算，并用 `≈` 标记。击毁价值只统计有可核对明细的场次。

## 本地运行

需要 Node.js 22 或更新版本。在项目根目录运行本地服务。

```text
node dev-server.mjs
```

打开 [首页](http://127.0.0.1:8788/) 或 [批量查询](http://127.0.0.1:8788/batch.html)。本地服务直接运行与云端相同的请求处理代码，首次查询需要连接数据源。可用 `MAGGOT_PORT` 环境变量更改本地端口。

```text
node --test maggot.test.mjs
```

## 部署到 GitHub Pages

1. 使用可部署 Workers 的 Cloudflare 账号运行 `npx wrangler login`，然后运行 `npx wrangler deploy --dry-run` 和 `npx wrangler deploy`。
2. 用 Wrangler 给出的 HTTPS 地址填写 `api-config.js` 的 `MAGGOT_API_BASE`。使用现有 GitHub Pages 发布源发布仓库根目录。
3. 在原站测试游戏内 ID、昵称、Steam64、比赛 ID 和批量刷新。检查来自 `https://zawinzala.github.io` 的请求是否得到允许，并确认 Worker 可以访问下方三个数据源。自定义预览域名可通过 Worker 的 `ALLOWED_ORIGINS` 环境变量添加，多个来源用逗号分隔。

| 来源 | 用途 |
| --- | --- |
| `api.brokenarrowgame.tech` | 游戏内 ID 对应的基础资料、Elo 和近期比赛 ID |
| `s3.brokenarrowgame.tech` | 完整比赛战报 |
| `bot.batrace.top` | 昵称、Steam64 和搜索对话框里的数字 ID 查询 |

V2.4 的 `old.html` 作为旧版记录保留。断箭蛆指数供游戏战绩分析使用，数据来自游戏服务和第三方 BATrace。
