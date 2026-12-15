@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>&1
if errorlevel 1 goto failed
if not exist "node_modules\.bin\vite.cmd" (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
for %%F in (catalog.json tables.json story.json animations.json pictures.json ui.json ui\stamp_cn_ok.png ui\stream_cho_end.png ui\stream_cho_meta.png ui\stream_cho_body.png ui\ide_moon.png pictures\wikipedia.png pictures\auto_ending.png ui\HappyParticle.png sound\pien.ogg sound\LINE_Call.ogg sound\kari.ogg sound\zubasi.ogg sound\dosa.ogg sound\chime_horror.ogg sound\Tetehen.ogg sound\gagagagaga.ogg sound\yokan.ogg sound\kuraiSelect.ogg DinkieBitmap-7px.ttf zpix.ttf PixelMplus10-Regular.ttf sound\Click.ogg sound\bluescreen.ogg sound\Odekake_zazaza.ogg sound\mainloop_kenjo.ogg sound\nadenade_1.ogg sound\ending_ginga.ogg) do (
  if not exist "local-content\game\%%F" goto import
)
for %%A in (a b c d g) do if not exist "local-content\game\frames\stream_ame_drag_%%A-0.png" goto import
for /L %%I in (1,1,4) do if not exist "local-content\game\sound\takepill_lv%%I.ogg" goto import
for /L %%I in (1,1,32) do if not exist "local-content\game\video\psyche%%I.mp4" goto import
node -e "const c=require('./local-content/game/catalog.json'),s=require('./local-content/game/story.json');process.exit(c.source&&c.streams&&c.animation&&c.medicineMovies===32&&require('./local-content/game/pictures.json').Ngocredits_1&&c.data?.Album&&c.data?.Numbers===18&&c.data?.Journeys===4&&s.places?.[0]?.active&&s.completed?.[30]&&s.streams?.Hnahaisin_5&&s.streams?.Ending_Ginga_haishin?.music&&s.streams?.Ending_Meta_haishin?.cues.some(x=>x.choices?.length)&&typeof s.forumArt==='string'&&s.replies?.Angel?.length&&s.threads?.Grand?.length&&s.threads?.NetShut?.length&&s.events?.Event_Instead?.input&&s.streams?.Gamejikkyou_1?.cues.some(x=>x.type==='crowd')?0:1)"
if errorlevel 1 goto import
goto launch

:import
call npm.cmd run import:local
if errorlevel 1 goto failed

:launch
node -e "fetch('http://127.0.0.1:5176/local/catalog.json',{signal:AbortSignal.timeout(1500)}).then(r=>r.json()).then(c=>process.exit(c.source&&c.streams?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  if /I not "%BROWSER%"=="none" start "" "http://127.0.0.1:5176/"
  echo Game is running at http://127.0.0.1:5176/
  goto done
)
call npm.cmd run dev -- --open
if errorlevel 1 goto failed

:done
popd
exit /b 0

:failed
echo Unable to launch. See README.md for setup and troubleshooting.
popd
pause
exit /b 1

