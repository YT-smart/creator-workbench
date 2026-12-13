# 工具安装与账号绑定

## 飞书：插件优先；不够再用 CLI

在 Mork 的「插件」里找到飞书并启用/连接；其他 Agent 用其可信飞书连接器。验证连接器是否具备**用户身份**与所需操作，尤其是空结构复制、仪表盘组件、按钮工作流。插件能做的部分继续用插件；它不具备所需能力时，请求补装官方 CLI。只读或沙箱权限不足按宿主批准流程走，不绕开。

可交给具备终端的 Agent 的安装提示词：

> 帮我安装飞书 CLI：https://open.feishu.cn/document/no_class/mcp-archive/feishu-cli-installation-guide.md

先测试 `lark-cli --version`、`lark-cli base +base-create --help`。缺装时阅读官方安装指南，核对 npm 正式包名 `@larksuite/cli`，按官方方式安装 CLI 和配套 Skill（指南提供 `npm install -g @larksuite/cli` 和 `npx -y skills add https://open.feishu.cn --skill -y`）。没有 Node 或 npm 时先说明依赖；如果宿主的技能目录不同，按宿主的安装 UI，不猜目录、不改宿主配置。已有应用配置不要重建；仅首次无配置时依官方指南执行 `lark-cli config init --new`。初始化和登录是两步，应用就绪不代表用户令牌可用。

1. `lark-cli auth status --json --verify` 检查用户身份就绪；不要打印凭据。业务命令必须显式 `--as user`，不可见资料不改用 bot。
2. 要登录时，以 `lark-cli auth login --help` 和当前官方 Skill 为准，Agent 优先 `lark-cli auth login --domain base --no-wait --json`，比全域倾向更小；缺特定权限只补对应 scope。若 CLI 提示 `console_url`，分清是管理员开通应用权限还是用户确认。拿到链接后以 `lark-cli auth qrcode <原样授权链接> --output <相对文件名.png>` 生成二维码，私下展示 URL 与 PNG。`device_code` 留在本轮授权上下文，不展示、不持久化。
3. 用户确认后，用同机 `lark-cli auth login --device-code <本轮 device_code> --json` 收尾；再核对 `auth status` 或目标 Base 的只读请求，确认返回的 identity 是 user。若未取得刷新凭据，按工具提示补 `offline_access`/管理员能力；若非必要的搜索权限缺失，仍可凭明确 URL 或 token 验证目标，不阻断有权限的部分。
4. `failed to acquire key/token storage lock` 先检查沙箱，必要时仅对同一命令请求一次合规权限提升；网络 EOF/超时先按网络问题处理，不等同于撤销授权。明确 refresh 失效才重新授权。

## 抖音：官方 CLI + 官方 Skill

安装提示词：

> 参考这份指南安装抖音开放 CLI 和 Skill，并引导我登录：
> https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md

先运行 `douyin-open-cli --version`、`douyin-open-cli video list --help`。若命令没在 PATH，Windows 检查官方安装目录 `%LOCALAPPDATA%\douyin-open-cli\bin`，macOS/Linux 检查 `~/.local/bin`，确认后用本机实际可执行文件全路径。缺装时只用官方 CDN 安装包，下载到临时目录并检查来源、签名/校验和与架构。Windows 使用 `install.ps1` 或官方 ZIP 校验流程，macOS/Linux 使用 `install.sh`；不关闭证书校验、系统执行策略或组织限制。终端能调用 CLI 不代表宿主已发现 Skill；通过宿主支持的方式安装官方 Skill，必要时开启新会话。Windows 不要假设支持 CLI 自升级；升级沿原安装路径并遵循官方指南，不为一个读接口失效盲目重装。

1. 按官方认证文档使用非阻塞扫码：`douyin-open-cli auth login --begin`。若复用有效票据直接返回 success，不发新码；若 pending，私下显示该次返回的 PNG 与按本地时区显示的过期时间，不把路径当成二维码。核对客户端申请的权限，用户不接受就停。
2. 用户说扫完后才运行同一二进制 `douyin-open-cli auth login --complete`。若 pending 按工具指引等确认，不能提前轮询；过期重新 `--begin`。扫过不等于已通过，以 `success` 及实际 `video list --count 2` 成功读取为准。
3. 业务调用过期时先让官方 CLI 正常续期；`AUTH_DEVICE_UNAVAILABLE` 是设备注册/设备标识不可用，`cannot lock credentials ... permission denied` 是凭据存储权限，两者都不是用户取消了授权。优先解决本机网络或按宿主许可使用原命令；不伪造设备、不把 token 私钥迁移到工作区或明文环境。不把权限错误、下载错误或接口已下线当作需要扫码。
4. 业务验证只读本人的两条作品，不刷播放、抓关注列表、发评论或投稿。若版本移除了粉丝/作品详情接口，按实际 `--help` 和业务响应处理，保留可读项。
