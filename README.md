# VPS Monitor

五台 Linux 服务器的监控站点源码。前端和后端分别维护在两个 Git 仓库，并作为本仓库的 submodule 引入：

| 目录 | 内容 |
| --- | --- |
| [`monitor-frontend`](https://github.com/touchandgo0919/monitor-frontend) | 静态页面、世界地图、Home 登录桥接页 |
| [`monitor-backend`](https://github.com/touchandgo0919/monitor-backend) | Python API、服务器采集器、定时任务探针、systemd 与 Nginx 配置 |

线上站点：[vps.zhaoyouning.com](https://vps.zhaoyouning.com/)；当前部署在 Oracle AMD-2。页面仅允许 Home 管理员查看。五台服务器每 10 秒主动上报 CPU、内存、磁盘、网络速率与运行时间；45 秒未上报则显示离线。定时任务探针每两分钟采集 systemd timer 与 cron 的安全摘要。

网络链路按本机、阿里云、海外网关和三网参考点分段观察，资源历史覆盖五台主机。设计、验证和恢复方式见 [网络监控评审](docs/reviews/network.html)。

## 获取源码

```sh
git clone --recurse-submodules https://github.com/touchandgo0919/monitor-design.git
cd monitor-design
```

已克隆主仓库时：

```sh
git submodule update --init --recursive
```

更新两个组件并记录新的 submodule 版本：

```sh
git submodule update --remote monitor-frontend monitor-backend
git add monitor-frontend monitor-backend
git commit -m "Update monitor components"
```

## 数据流

```text
五台服务器上的 agent.py ──HTTPS + 每台独立的 Bearer token──> POST /api/ingest
                                                            │
                                                            ▼
                                                       SQLite 快照和分钟历史
                                                            │
Home 管理员登录 ──Home 授权桥──> /api/login ──管理员会话──> /api/nodes、/api/tasks、/api/insights
                                                            │
                                                            ▼
                                             地图、节点卡片、定时任务、链路与历史
```

北京和大阪各有两台机器。地图按城市聚合为一个带数量的标记，点击标记会在该城市的机器之间切换；点击顶部卡片可以直接选中具体机器。列表视图保留每台机器的完整指标。

## 部署与安全

部署细节、配置示例和维护命令见 [`monitor-backend/README.md`](monitor-backend/README.md)，页面结构见 [`monitor-frontend/README.md`](monitor-frontend/README.md)。后端只监听 `127.0.0.1:18080`，由 Nginx 提供 HTTPS。Home Token 和服务器上报密钥均不在仓库中；服务端配置、环境文件、数据库与证书必须保留在服务器本地。

仓库中的 Nginx 与 systemd 文件是现有部署的模板。当前线上目录为 `/opt/vps-monitor` 和 `/opt/vps-monitor-agent`，因此可从 submodule 检出后按后端文档复制相应文件发布。不要直接把含密钥的 `/etc/vps-monitor/config.json`、`/etc/vps-monitor-agent.env` 或 SQLite 数据库提交到 Git。
