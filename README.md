# 百宝袋（利益分析）

这是一个手机优先的静态网页原型，不依赖服务器即可打开使用。

## 已实现

- 登录名进入，按登录名分别保存本地用户档案
- 新用户首次建档，至少填写 3 项才能进入提问界面
- 档案字段：国家/地区、年龄、性别、家庭、教育、工作、当前压力
- 问题分析由 AI 接口完成，页面用普通人能听懂的话展示
- 回答结构：是什么、为什么、怎么做、一句话
- 答案复制
- 可选评分和评分原因，本地保存

## 给所有人使用的方式

不能只发 `index.html` 给别人用，因为 AI Key 不能放在前端。正确结构是：

- 前端网页：用户打开页面、填写档案、输入问题
- 后端接口：只做代理，每个用户可以用自己的 DeepSeek Key
- 用户评分：回传到后端，写入 `feedback.jsonl`

## 本地启动

```bash
cp .env.example .env
```

打开 `.env`，填写：

```text
DEEPSEEK_MODEL=你的模型ID
```

如果你希望每个用户都用自己的 API Key，`DEEPSEEK_API_KEY` 可以留空。用户会在建档页面填写自己的 Key。

然后启动：

```bash
npm start
```

访问：

```text
http://127.0.0.1:4173
```

## 接入 DeepSeek 和评分回传

前端接口地址在 `app.js`：

```js
const deepSeekProxyUrl = "/api/ask";
const feedbackProxyUrl = "/api/feedback";
```

这代表网页会请求同一个网站下的后端接口。不要把 DeepSeek API Key 写死进 `app.js` 或 `index.html`。

当前做法是：用户在档案页填写自己的 Key，浏览器本地保存，提问时发送给 `/api/ask`，服务端临时拿它去请求 DeepSeek。

## 部署给别人用（推荐 Render）

1. 把整个项目上传到 GitHub。
2. 打开 Render，新建 `Web Service`。
3. 选择这个 GitHub 仓库。
4. Render 会读取 `render.yaml`，自动使用：

```bash
npm install
npm start
```

5. 环境变量保持默认即可。因为每个用户在网页里填写自己的 DeepSeek API Key，服务器不需要统一配置你的 Key。
6. 部署完成后，Render 会给一个 HTTPS 地址，别人打开这个地址就能用。

## 部署给别人用（Railway）

1. 把整个项目上传到 GitHub。
2. 打开 Railway，选择 `Deploy from GitHub repo`。
3. Railway 会读取 `railway.json`，启动命令是：

```bash
npm start
```

4. 添加公开域名后，把这个 HTTPS 地址发给别人。

## 普通云服务器部署

把整个项目放到服务器，然后配置环境变量：

```bash
DEEPSEEK_MODEL="你的模型ID"
PORT=4173
HOST=0.0.0.0
```

启动：

```bash
npm start
```

然后把服务器域名绑定到这个服务，别人访问你的域名，填写自己的 DeepSeek API Key 后就能用。

正式上线必须使用 HTTPS，因为用户会提交自己的 API Key。

评分会先保存在浏览器本机，也会回传到服务端的 `feedback.jsonl`。
