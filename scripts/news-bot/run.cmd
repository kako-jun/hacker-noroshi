@echo off
rem ニュース自動投稿の実行用ラッパー。uv があれば uv、なければ python / py -3 で動かす。
rem 認証情報は環境変数、または --env-file で渡す（例: run.cmd --env-file %USERPROFILE%\.config\hacker-noroshi\bot.env）
chcp 65001 >nul
set PYTHONUTF8=1
set "HERE=%~dp0"
where uv >nul 2>nul
if %errorlevel%==0 (
  uv run python3 "%HERE%news_bot.py" %*
  exit /b %errorlevel%
)
where python >nul 2>nul
if %errorlevel%==0 (
  python "%HERE%news_bot.py" %*
  exit /b %errorlevel%
)
py -3 "%HERE%news_bot.py" %*
exit /b %errorlevel%
