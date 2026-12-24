import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './benchmark3d.css'
import { Benchmark3DPage } from './components/benchmark/Benchmark3DPage'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Benchmark3DPage />
  </StrictMode>,
)
