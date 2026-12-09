@echo off
rem ニュース自動投稿の実行用ラッパー。uv があれば uv、なければ python / py -3 で動かし、本体の終了コードを返す。
rem 認証情報は環境変数、または --env-file で渡す（例: run.cmd --env-file %USERPROFILE%\.config\hacker-noroshi\bot.env）
rem ログは %LOCALAPPDATA%\hacker-noroshi-news-bot\bot.log に追記する（--log-file で変更可）。
chcp 65001 >nul
set PYTHONUTF8=1
set "HERE=%~dp0"
set "LOGOPT=--log-file "%LOCALAPPDATA%\hacker-noroshi-news-bot\bot.log""

where uv >nul 2>nul
if not errorlevel 1 goto use_uv
where python >nul 2>nul
if not errorlevel 1 goto use_python
goto use_py

:use_uv
uv run python3 "%HERE%news_bot.py" %LOGOPT% %*
exit /b %errorlevel%

:use_python
python "%HERE%news_bot.py" %LOGOPT% %*
exit /b %errorlevel%

:use_py
py -3 "%HERE%news_bot.py" %LOGOPT% %*
exit /b %errorlevel%
