import { Routes, Route, Navigate } from "react-router-dom";
import { useEffect } from "react";
import Snow         from "./components/Snow";
import Navbar       from "./components/Navbar";
import { ToastProvider } from "./components/Toast";
import AuthPage     from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import UploadPage    from "./pages/UploadPage";
import ChatPage      from "./pages/ChatPage";
import TranscriptPage from "./pages/TranscriptPage";
import HistoryPage  from "./pages/HistoryPage";
import { useAuth }  from "./hooks/useAuth";
import "./index.css";
import "./App.css";

function ProtectedLayout({ auth }) {
  return (
    <>
      <Navbar username={auth.username} onLogout={auth.logout} />
      <Routes>
        <Route path="/dashboard"  element={<DashboardPage  username={auth.username} />} />
        <Route path="/upload"     element={<UploadPage     userId={auth.userId} orgId={auth.orgId} token={auth.token} />} />
        <Route path="/chat"       element={<ChatPage       token={auth.token} userId={auth.userId} orgId={auth.orgId} />} />
        <Route path="/transcript" element={<TranscriptPage token={auth.token} />} />
        <Route path="/history"    element={<HistoryPage    token={auth.token} />} />
        <Route path="*"           element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  const auth = useAuth();

  // Update tab title
  useEffect(() => {
    document.title = "Vidoraa ❄️ — AI Video Intelligence";
  }, []);

  const isAuthed = auth.step === "loggedIn";

  return (
    <ToastProvider>
      {/* Global snowfall — always visible */}
      <Snow />

      <div style={{ position: "relative", zIndex: 1, minHeight: "100vh" }}>
        {!isAuthed ? (
          <Routes>
            <Route path="*" element={<AuthPage auth={auth} />} />
          </Routes>
        ) : (
          <ProtectedLayout auth={auth} />
        )}
      </div>
    </ToastProvider>
  );
}
