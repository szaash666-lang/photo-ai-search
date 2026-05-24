# 照片语义检索网站 MVP

一个基于 `Next.js 15 + React 19 + Node.js SQLite + 阿里百炼` 的本地照片语义检索应用。

它解决的是传统“按文件名找图”效率低的问题：你可以先把本地照片批量上传建索引，再用自然语言或一张查询图片做语义检索。同时支持标签筛选、单张自动标签、批量标签操作和照片元数据管理。

## 项目目标

- 上传本地照片并建立语义向量索引
- 使用自然语言检索照片
- 使用一张图片检索相似照片
- 对照片进行标签、标题、描述、拍摄时间和地点维护
- 使用 AI 自动生成标签、建议标题和一句话描述
- 在本地文件系统和本地 SQLite 中完成全部存储

## 功能概览

### 已实现能力

- 照片批量上传
- 去重索引，按文件内容哈希避免重复入库
- 自动生成缩略图
- 文本语义检索
- 图片语义检索
- 标签筛选
- 标签模式切换：`任一匹配` / `全部匹配`
- 单张照片详情查看与编辑
- 单张自动标签
- 批量追加标签
- 批量替换标签
- 批量自动标签
- 批量删除照片

### 当前筛选规则

- 当前版本仅保留标签筛选
- 不再提供时间、格式、尺寸、文件大小筛选

## 技术栈

- 前端：`Next.js 15`、`React 19`
- 服务端：`Next.js Route Handlers`
- 图片处理：`sharp`
- 数据库存储：`node:sqlite`
- 向量能力：阿里百炼 `qwen3-vl-embedding`
- 自动标签：阿里百炼视觉模型，默认 `qwen3.6-plus`
- 测试：`Vitest`
- 代码检查：`ESLint`

## 运行环境

### 必需条件

- Node.js `22.5+`
- 一个可用的阿里百炼 `DASHSCOPE_API_KEY`

之所以要求 Node 22.5+，是因为项目直接使用了 Node 内置的 `node:sqlite`。

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制示例配置：

```bash
cp .env.example .env.local
```

编辑 `.env.local`：

```bash
DASHSCOPE_API_KEY=your_real_api_key
# DASHSCOPE_EMBEDDING_MODEL=qwen3-vl-embedding
# DASHSCOPE_VISION_MODEL=qwen3.6-plus
```

### 3. 启动开发服务

```bash
npm run dev
```

默认访问：

```text
http://localhost:3000
```

### 4. 基本使用流程

1. 选择本地照片并上传
2. 等待系统生成缩略图、向量和索引
3. 在页面顶部使用文字或图片发起检索
4. 根据需要填写标签筛选条件
5. 在照片详情页编辑标题、描述、标签、拍摄时间和地点
6. 使用单张或批量自动标签补全元数据

## 环境变量说明

### `DASHSCOPE_API_KEY`

- 必填
- 阿里百炼 API key
- 未配置时，上传、文本检索、图片检索和自动标签都会失败

### `DASHSCOPE_EMBEDDING_MODEL`

- 可选
- 默认值：`qwen3-vl-embedding`
- 用于文本和图片统一向量化

### `DASHSCOPE_VISION_MODEL`

- 可选
- 默认值：`qwen3.6-plus`
- 用于自动标签、建议标题和描述生成

## 脚本命令

### 开发

```bash
npm run dev
```

启动 Next.js 开发服务器。

### 构建

```bash
npm run build
```

生成生产构建。

### 生产运行

```bash
npm run start
```

基于构建产物启动服务。

### 代码检查

```bash
npm run lint
```

运行 ESLint。

### 测试

```bash
npm test
```

运行全部 Vitest 测试。

### 测试监听

```bash
npm run test:watch
```

以 watch 模式运行测试。

## 数据存储

项目把照片文件、缩略图和数据库都放在本地 `storage/` 下：

- 原图：`storage/photos/`
- 缩略图：`storage/thumbs/`
- SQLite 数据库：`storage/photos.sqlite`

`storage/` 默认不会提交到 Git。

### 数据项说明

每张照片会保存以下信息：

- 基础文件信息：文件名、类型、大小、宽高、SHA-256
- 存储路径：原图路径、缩略图路径
- 索引信息：1024 维 embedding
- 元数据：标题、描述、标签、拍摄时间、地点
- 自动标签信息：自动标签列表、自动标签状态
- 系统时间：创建时间

### 去重机制

上传时会先对原文件计算 `SHA-256`：

- 如果哈希已存在，跳过索引
- 如果哈希不存在，才会生成缩略图、向量并入库

## 核心工作流

### 上传索引流程

1. 前端选择一张或多张照片
2. 服务端校验文件类型和大小
3. 读取图片尺寸
4. 生成缩略图
5. 生成适合向量模型的压缩图片 Data URL
6. 调用阿里百炼 embedding 接口生成 1024 维向量
7. 把原图、缩略图和元数据写入本地存储
8. 写入 SQLite

### 文本检索流程

1. 前端提交文字查询
2. 服务端把文本向量化
3. 取出本地已索引照片
4. 计算余弦相似度
5. 根据标签筛选进一步过滤
6. 返回排序结果与相似度分数

### 图片检索流程

1. 前端上传一张查询图
2. 服务端把图片压缩成向量输入格式
3. 调用 embedding 接口生成查询向量
4. 与本地照片向量计算相似度
5. 应用标签筛选
6. 返回排序结果

### 自动标签流程

1. 读取目标照片原图
2. 转成模型可接受的数据 URL
3. 调用视觉模型生成 JSON
4. 解析标签、建议标题和描述
5. 保存到 SQLite

## API 概览

以下接口均由 Next.js Route Handlers 提供。

### 照片列表与上传

#### `GET /api/photos`

- 作用：获取照片列表
- 支持参数：
  - `tags`：逗号分隔标签
  - `tagMode`：`any` 或 `all`

#### `POST /api/photos`

- 作用：上传并索引照片
- 请求类型：`multipart/form-data`
- 字段：
  - `photos`：一张或多张图片

### 单张照片

#### `GET /api/photos/:id`

- 作用：获取单张照片详情

#### `PATCH /api/photos/:id`

- 作用：更新单张照片元数据
- 支持字段：
  - `title`
  - `description`
  - `tags`
  - `capturedAt`
  - `location`

#### `DELETE /api/photos/:id`

- 作用：删除单张照片
- 删除内容：
  - 数据库记录
  - 原图文件
  - 缩略图文件

### 单张自动标签

#### `POST /api/photos/:id/auto-tags`

- 作用：为单张照片生成自动标签
- 返回：
  - `autoTags`
  - `autoTagStatus`
  - 可能补充的标题和描述

### 图片资源

#### `GET /api/photos/:id/asset?variant=original|thumb`

- 作用：获取原图或缩略图资源

### 批量操作

#### `POST /api/photos/batch`

- 作用：对多张照片执行批量操作
- 支持 action：
  - `append-tags`
  - `replace-tags`
  - `auto-tag`
  - `delete`

### 检索接口

#### `POST /api/search/text`

- 作用：文本语义检索
- 请求体示例：

```json
{
  "query": "海边日落",
  "limit": 40,
  "filters": {
    "tags": ["旅行", "海边"],
    "tagMode": "all"
  }
}
```

#### `POST /api/search/image`

- 作用：图片语义检索
- 请求类型：`multipart/form-data`
- 字段：
  - `query`：查询图片
  - `limit`：结果数量
  - `tags`：可选，逗号分隔标签
  - `tagMode`：可选，`any` 或 `all`

## 目录结构

```text
photo-semantic-search/
├── app/
│   ├── api/
│   │   ├── photos/
│   │   │   ├── [id]/
│   │   │   │   ├── asset/route.ts
│   │   │   │   ├── auto-tags/route.ts
│   │   │   │   └── route.ts
│   │   │   ├── batch/route.ts
│   │   │   └── route.ts
│   │   └── search/
│   │       ├── image/route.ts
│   │       └── text/route.ts
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── lib/
│   ├── server/
│   │   ├── bailian.ts
│   │   ├── config.ts
│   │   ├── db.ts
│   │   ├── files.ts
│   │   ├── image.ts
│   │   ├── photos.ts
│   │   └── responses.ts
│   ├── types.ts
│   └── vector.ts
├── tests/
├── .env.example
├── package.json
└── README.md
```

## 关键模块说明

### `app/page.tsx`

- 页面主入口
- 负责上传、检索、筛选、批量操作和详情弹层交互

### `lib/server/bailian.ts`

- 封装阿里百炼调用
- 包括文本 embedding、图片 embedding 和自动标签生成

### `lib/server/photos.ts`

- 核心照片数据访问层
- 负责增删改查、筛选、搜索结果组装和元数据更新

### `lib/server/db.ts`

- SQLite 初始化与连接管理
- 自动补齐照片元数据字段

### `lib/server/files.ts`

- 文件读写、删除、哈希计算和上传校验

### `lib/server/image.ts`

- 图片尺寸读取
- 缩略图生成
- 向量输入图压缩与转换

## 模型与限制

### Embedding 模型

- 默认：`qwen3-vl-embedding`
- 输出维度固定为 `1024`

### 视觉模型

- 默认：`qwen3.6-plus`
- 用于自动标签、标题建议、描述建议

### 文件限制

- 支持类型：`JPEG`、`PNG`、`WebP`、`GIF`
- 单张上传上限：`25 MB`
- 向量前压缩图像上限：`4 MB`

## 测试说明

项目内置以下测试：

- `tests/api.test.ts`
  - 覆盖上传、列表、文本检索、图片检索、详情编辑、删除、批量操作、自动标签
- `tests/bailian.test.ts`
  - 覆盖百炼响应解析
- `tests/files.test.ts`
  - 覆盖文件工具函数
- `tests/vector.test.ts`
  - 覆盖向量相关逻辑

建议在提交前至少执行：

```bash
npm run lint
npm test
```

## 常见问题

### 1. 启动时报缺少 `DASHSCOPE_API_KEY`

说明没有正确配置 `.env.local`，请确认：

- 文件名是 `.env.local`
- 键名是 `DASHSCOPE_API_KEY`
- 值是实际可用的百炼 key，而不是示例占位符

### 2. 为什么要求 Node 22.5 以上

因为项目使用了 Node 自带的 `node:sqlite`，旧版本 Node 无法正常运行。

### 3. 上传成功但没有检索结果

可能原因：

- 图片还没有完成索引
- 百炼 embedding 调用失败
- 当前标签筛选把结果过滤掉了
- 查询文本与照片内容语义差距较大

### 4. 为什么图片会被判定为重复

系统按图片原始内容的 `SHA-256` 去重，只要文件内容相同，即使文件名不同，也会视为重复照片。

### 5. 删除照片会删除什么

会一起删除：

- SQLite 中的照片记录
- 原图文件
- 缩略图文件

## 适合的后续扩展

- 增加分页或虚拟列表，支持更大照片库
- 引入更完整的 EXIF 提取
- 增加按时间、地点、相册维度筛选
- 支持用户登录与多库隔离
- 引入更高效的向量索引结构
- 支持离线重建索引任务

## 参考文档

- [阿里百炼多模态 Embedding API](https://help.aliyun.com/zh/model-studio/developer-reference/multimodal-embedding-api-reference)
