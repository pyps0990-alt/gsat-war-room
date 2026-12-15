# AI 功能設定（錯題本）

錯題本的「AI 讀題填表」「反思」「AI 解析」「錯題練習」都透過 `/api/ai` 呼叫模型。
金鑰只放在 Vercel 的環境變數，不會出現在網頁原始碼裡。

到 Vercel 專案 → **Settings → Environment Variables** 設定，存好後到 Deployments 對最新一版按 **Redeploy** 才會生效。

| 變數 | 必填 | 用途 |
|---|---|---|
| `GEMINI_API_KEY` | 是 | Google Gemini（模型選單裡的 Gemini Flash、Gemini Pro）。到 Google AI Studio 建立金鑰。 |
| `ANTHROPIC_API_KEY` | 選填 | Anthropic Claude。有設定，模型選單的「Claude」才能選。到 Claude Console（platform.claude.com）建立金鑰，依用量付費。 |
| `GEMINI_MODEL` | 選填 | 指定 Gemini Flash 用的模型名稱，預設 `gemini-flash-latest`。 |
| `GEMINI_PRO_MODEL` | 選填 | 指定 Gemini Pro 用的模型名稱，預設 `gemini-pro-latest`（不能用時自動改 `gemini-2.5-pro`）。 |
| `CLAUDE_MODEL` | 選填 | 指定 Claude 模型，預設 `claude-opus-5-5`。 |

## 怎麼選模型

錯題本最上方「AI 學習助手」的**模型**選單可以隨時切換，設定會記在這台裝置。

- **Gemini Flash**：最快，免費額度最多，日常讀題、出類題夠用。
- **Gemini Pro**：推理比較強，數學、物理計算題解析建議用這個；每次要多等一點時間，免費額度較少。
- **Claude**：解題與錯點分析最仔細；需要另外付費的 API 金鑰。

沒有設定金鑰的模型會在選單裡顯示「未設定」而不能選。
