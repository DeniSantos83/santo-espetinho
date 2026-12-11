import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import CardapioPublico from "./pages/publico/CardapioPublico"

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <CardapioPublico />
  </StrictMode>
)
