# 学校 Outlook / Microsoft Entra SSO 部署

## 行为与安全边界

登录页同时保留：

- 原有账号密码登录（`POST /api/auth/login`）；
- 学校 Outlook 邮箱登录（Microsoft Entra ID，OIDC Authorization Code + PKCE S256）。

OIDC 回调会验证 `state`、`nonce`、PKCE、签发者、受众、授权方、签名算法和 JWKS。学生身份验证成功后，同时签发正式 `owk_v11_session` 和现有移动端使用的 `owk_session`。

系统只按 `(eventId, issuer, externalSubject)` 查找正式用户，并要求管理员预先设置 `User.appProfileId`。**不会按邮箱、显示名、用户名或 `Person.code` 自动绑定**。未预置正式用户或未关联学生资料时，登录失败关闭。

## 1. 注册 Entra 应用

在学校 Microsoft Entra 管理中心创建 Web 应用注册：

1. Supported account types 选择“仅此组织目录中的帐户”（Single tenant）。
2. 添加 Web Redirect URI：
   - 本地：`http://localhost:3000/api/v1/auth/oidc/callback`
   - 生产：`https://msoweek.site/api/v1/auth/oidc/callback`
3. 创建 Client Secret，并将值保存到部署环境；不要提交到 Git。
4. OpenID 权限至少包含 `openid profile email`。

不要使用 `common`、`organizations` 或消费者 Microsoft 账号端点。必须填写学校目录的具体 Tenant ID，确保只有该学校租户签发的 Token 能通过验证。

## 2. 配置环境变量

将 `{tenant-id}` 替换为学校 Tenant ID：

```dotenv
OIDC_ISSUER=https://login.microsoftonline.com/{tenant-id}/v2.0
OIDC_CLIENT_ID={application-client-id}
OIDC_CLIENT_SECRET={client-secret-value}
OIDC_AUTHORIZATION_ENDPOINT=https://login.microsoftonline.com/{tenant-id}/oauth2/v2.0/authorize
OIDC_TOKEN_ENDPOINT=https://login.microsoftonline.com/{tenant-id}/oauth2/v2.0/token
OIDC_JWKS_URI=https://login.microsoftonline.com/{tenant-id}/discovery/v2.0/keys
OIDC_REDIRECT_URI=https://msoweek.site/api/v1/auth/oidc/callback
OIDC_SCOPES=openid profile email
OIDC_EVENT_ID={formal-event-database-id}
OIDC_ID_TOKEN_ALG=RS256
```

本地开发只把 `OIDC_REDIRECT_URI` 改为本地回调 URL。Vercel Preview URL 需要在 Entra 中逐一登记，配置值必须与实际回调的 origin 和 pathname 完全一致。

## 3. 应用迁移

部署前应用迁移 `20260801000000_link_oidc_user_to_app_profile`。该迁移只增加可空、唯一的显式映射和外键，不自动修改已有用户。

## 4. 预置并关联学生

每个 SSO 学生必须已存在：

1. 一个正式 `User`，其 `eventId`、`issuer`、`externalSubject` 与该 Entra 应用签发的 OIDC 身份一致；
2. 一个现有 `Person` 学生资料；
3. `User.appProfileId = Person.id` 的一对一关联。

可在受控管理会话中执行如下参数化更新（示例值不可直接用于生产）：

```sql
UPDATE "User"
SET "appProfileId" = (
  SELECT "id" FROM "Person" WHERE "code" = :person_code
)
WHERE "id" = :formal_user_id
  AND "eventId" = :event_id;
```

更新后必须检查恰好影响一行，并确认 `appProfileId` 非空。唯一索引会阻止两个正式身份关联同一份学生资料。

`externalSubject` 是该 OIDC 客户端收到并验证的 `sub`，不是邮箱地址。邮箱可能改名或重新分配，不得代替不可变身份键。

## 5. 验收

使用一个已预置测试账号验证：

1. 账号密码登录仍能进入 `/home`；
2. “使用学校 Outlook 邮箱登录”只允许学校租户账号；
3. SSO 成功后进入 `/home`，并可访问依赖现有学生会话的页面和 API；
4. 未预置或未关联账号不能获得学生会话；
5. 任一注销入口都会同时清除 `owk_session` 和 `owk_v11_session`；
6. 修改后的 `return_to`、回调地址、`state` 或 `nonce` 均被拒绝。
