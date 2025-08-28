import { useState } from 'react'
import reactLogo from './assets/react.svg'
import viteLogo from '/vite.svg'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { BrowserRouter as Router, Routes, Route } from "react-router-dom"
import RegisterPage from "./RegisterPage"
import Home from "./Home"
import LoginPage from "./LoginPage"
import DownloadPage from "./DownloadPage"

function App() {
  return (
    <>

      <Router>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path= "/download" element={<DownloadPage />} />
        </Routes>
      </Router>


    </>
  )
}

export default App
