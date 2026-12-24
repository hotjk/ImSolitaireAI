# 我是纸牌

将 2011 年 iOS 纸牌 `ImSolitaire` 迁移到 Godot 4，目标平台为 Windows、macOS 与 Web。

## 运行

1. 安装 Godot 4.7.2 或兼容的 4.x 版本。
2. 如资源尚未生成，执行：

```bash
python tools/convert_assets.py
```

3. 用 Godot 打开 `godot/project.godot`，或：

```bash
Godot_v4.7.2-stable_mono_win64.exe --path godot
```

本机编辑器路径：`C:\Users\zhong\Software\Dev\Godot_v4.7.2-stable_mono_win64`

## 导出

本机编辑器是 4.7.2 mono，Windows / macOS 使用 `.NET` 导出模板，目录为 `%APPDATA%\Godot\export_templates\4.7.2.stable.mono`。Godot 4 的 mono 编辑器不能导出 Web，Web 需要标准版编辑器和标准导出模板。模板备份也放在各编辑器安装目录的 `export_templates` 下：mono 编辑器对应 `4.7.2.stable.mono`，标准编辑器对应 `4.7.2.stable`。

```bash
Godot_v4.7.2-stable_mono_win64_console.exe --headless --path godot --export-release "Windows Desktop" ../dist/windows/ImSolitaire.exe
Godot_v4.7.2-stable_win64_console.exe --headless --path godot --export-release "Web" ../dist/web/index.html
```

macOS 包建议在 Mac 上导出并签名。Web 导出后先压缩，再启动本地服务：

```bash
python tools/serve_web.py --precompress
python tools/serve_web.py --port 8060
```

然后打开 `http://127.0.0.1:8060/`。

## 调试参数

Web 可用 URL 参数直接进入调试局面，桌面可用同样的命令行参数：

- `?debug=faceup`：开局 7 列全部翻开，牌库仍为背面
- `?debug=last`：只剩最后一列底部 1 张背面牌，其余牌都已翻开
- `?debug=collect`：全部翻开且牌库已空，进入后自动归集
- `?debug=one`：只剩黑桃 K 即可完成
- `?debug=win`：直接进入胜利烟花和抽奖
- `?seed=1`：指定洗牌种子，可与 `debug` 一起使用

例如：`http://127.0.0.1:8060/?debug=last&seed=1`

桌面示例：

```bash
Godot_v4.7.2-stable_mono_win64.exe --path godot -- --debug=faceup --seed=1
```

## 测试

```bash
Godot_v4.7.2-stable_mono_win64_console.exe --headless --path godot --script res://tests/run_tests.gd
```

## 目录

- `ImSolitaire/`：原始 iOS 工程，只读保留。这是子模块，克隆时使用 `git clone --recurse-submodules`
- `godot/`：新工程
- `docs/RULES.md`：规则还原说明
- `tools/convert_assets.py`：图集、背景、音效转换
