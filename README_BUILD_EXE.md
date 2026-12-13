# 极压 7Z — 开源桌面版（Windows `.exe` 安装程序）构建指南

本项目采用 **React + TypeScript 前端** + **Tauri v2 (Rust) 原生桌面后端** + **7-Zip 开源内核 (`7z.exe` + `7z.dll`)**，最终编译为体积小巧、纯净无广告的 **Windows NSIS `.exe` 安装程序**（含资源管理器右键“一键压缩/一键解压”菜单和 `.rar` / `.7z` / `.zip` / `.tar.gz` / `.iso` 文件关联）。

---

## 一、最省心方式：GitHub Actions 云端自动编译 `.exe`（无需本机装 Rust）

1. 在 GitHub 创建一个新仓库，将本源码包解压并推送到 `main` 分支。
2. 打开仓库顶部的 **Actions** 页面，运行 **Build Windows EXE Installer (Tauri + Rust + 7-Zip)** 工作流。
3. 等待约 5 分钟，工作流会自动：
   - 拉取官方开源 7-Zip `7z.exe` + `7z.dll`（原生支持 **RAR4/RAR5、7Z、ZIP、TAR、GZ、BZ2、XZ、ISO、CAB、WIM** 等 40+ 格式）
   - 运行 Rust 与 TypeScript 双端单元测试
   - 编译并打包生成 `极压 7Z_1.0.0_x64-setup.exe`
4. 在工作流底部的 **Artifacts** 中直接下载 `JiYa-7Z-Windows-EXE-Installer` 即可双击安装！

---

## 二、Windows 本地一键打包 `.exe`

### 前置环境（仅需安装一次）
- [Node.js 20+](https://nodejs.org/)
- [Rust (rustup)](https://rustup.rs/) 与 Microsoft C++ Build Tools
- [7-Zip](https://www.7-zip.org/)（将安装目录下的 `7z.exe` 与 `7z.dll` 复制到 `src-tauri/binaries/`）

### 构建命令
```powershell
npm install
npm install -D @tauri-apps/cli@2
npx tauri build --bundles nsis
```
编译完成后，`.exe` 安装程序位于：
`src-tauri/target/release/bundle/nsis/极压 7Z_1.0.0_x64-setup.exe`

---

## 三、配合 `erkamyaman/rust-anything` 渐进式迁移更多 TS 逻辑到 Rust

本项目已按 `rust-anything` 的行为一致性（Behavioral Parity）范式解耦了纯逻辑层（`src/server/sevenZipParser.ts`、`src/utils/archiveUtils.ts`）与 Rust 引擎（`src-tauri/src/archive_engine.rs`）：

```bash
# 1. 安装 rust-anything
cargo install rust-anything
# 或: npm install -g rust-anything

# 2. 检查工具链并分析可继续迁移至 Rust 的 TypeScript 模块
rust-anything doctor
rust-anything analyze .

# 3. 录制原 TypeScript 模块行为并与 Rust 实现执行 gate 校验
rust-anything setup
rust-anything next src-tauri
```

这样每将一项扩展功能（如批量重命名引擎、目录树构建、大文件分卷切分）从 TypeScript 迁移到 Rust，都可以用 `rust-anything` 自动回放真实输入并验证 100% 等价输出，最终全部编译进零依赖的原生 `.exe`！
