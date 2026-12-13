; 极压 7Z — Windows 资源管理器右键快捷菜单注册脚本 (NSIS Hook)
; 安装 .exe 时自动添加好压同款“一键解压 / 一键压缩”右键菜单，卸载时自动清理

!macro NSIS_HOOK_POSTINSTALL
  ; 为任意文件添加“使用 极压 7Z 打开/压缩”右键菜单
  WriteRegStr HKCU "Software\Classes\*\shell\JiYa7Z_Compress" "" "使用 极压 7Z 一键压缩..."
  WriteRegStr HKCU "Software\Classes\*\shell\JiYa7Z_Compress" "Icon" "$INSTDIR\极压 7Z.exe,0"
  WriteRegStr HKCU "Software\Classes\*\shell\JiYa7Z_Compress\command" "" '"$INSTDIR\极压 7Z.exe" --compress "%1"'

  ; 为文件夹添加右键一键压缩
  WriteRegStr HKCU "Software\Classes\Directory\shell\JiYa7Z_Compress" "" "使用 极压 7Z 打包此文件夹..."
  WriteRegStr HKCU "Software\Classes\Directory\shell\JiYa7Z_Compress" "Icon" "$INSTDIR\极压 7Z.exe,0"
  WriteRegStr HKCU "Software\Classes\Directory\shell\JiYa7Z_Compress\command" "" '"$INSTDIR\极压 7Z.exe" --compress "%1"'

  ; 为常见压缩包格式添加右键一键解压
  WriteRegStr HKCU "Software\Classes\*\shell\JiYa7Z_Extract" "" "使用 极压 7Z 解压到当前文件夹"
  WriteRegStr HKCU "Software\Classes\*\shell\JiYa7Z_Extract" "Icon" "$INSTDIR\极压 7Z.exe,0"
  WriteRegStr HKCU "Software\Classes\*\shell\JiYa7Z_Extract\command" "" '"$INSTDIR\极压 7Z.exe" --extract "%1"'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegKey HKCU "Software\Classes\*\shell\JiYa7Z_Compress"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\JiYa7Z_Compress"
  DeleteRegKey HKCU "Software\Classes\*\shell\JiYa7Z_Extract"
!macroend
