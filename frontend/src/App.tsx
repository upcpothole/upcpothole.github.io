import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import AdminPage from "./pages/AdminPage";
import PublicMapPage from "./pages/PublicMapPage";

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<PublicMapPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
