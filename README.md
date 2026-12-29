# 明希保全｜15 秒結帳挑戰

資安展原創 DDoS 防護互動示意。直接開啟 `index.html` 即可遊玩，單一檔案、可離線，無須後端或 CDN。

## 玩法

店裡擠滿只占位、不買東西的小白人。15 秒內從門口走到最裡面的櫃台結帳。

| | 電腦 | 手機／觸控螢幕 |
|---|---|---|
| 移動 | 方向鍵、WASD | 拖曳搖桿（按畫面任一處都會出現） |
| 推擠（冷卻 3 秒） | 空白鍵 | 「推擠」按鈕 |
| 明希保全（每場一次） | E、Enter 或按鈕 | 「明希保全」按鈕 |

- **明希保全**：掃描並標記無效人潮（白變紅），兩位保全把人疏散到四個出口。剩 4 秒以上時按下，一路直走都能過關。
- **極限通關**：不靠保全徒手擠到櫃台。每場人潮隨機，要看縫隙、抓推擠時機。

難度參數在 `src/game.js` 的 `TUNE`。`node test-game.cjs` 會用模擬玩家檢查各種玩法的通關率。

## 開發

```bash
npm install
npm run build
```

- `src/`：遊戲原始碼。`index.html` 是打包產物，請勿直接修改。
- `art/mingxi-store.blend`：可在 Blender 開啟的模型原始檔（由 Blender 5.3 儲存）。
- `art/build_models.py`：產生全部模型的腳本，會覆寫 `.blend` 與 `assets/models.glb`。

```bash
blender --background --python art/build_models.py
```

直接在 `.blend` 裡手動修改的內容不會自動進入遊戲；要改模型請改腳本，再執行腳本與 `npm run build`。

GitHub Pages：Settings → Pages 選 Deploy from a branch，再選 main / (root)。

不支援 WebGL 的裝置會自動改用 2D 畫面。本遊戲為教育情境示意，不會送出任何攻擊流量，也不代表真實產品效能保證。使用 [three.js](https://threejs.org)（MIT）。
