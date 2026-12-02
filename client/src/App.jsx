import { useEffect, useMemo, useState } from "react";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/+$/, "");
const API = API_BASE.endsWith("/api") ? API_BASE : `${API_BASE}/api`;
const readStoredUser = () => { try { return JSON.parse(localStorage.getItem("user")); } catch { return null; } };

async function api(path, options = {}) {
  const token = localStorage.getItem("token");
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

const initials = (name = "") => name.split(" ").map((v) => v[0]).join("").slice(0, 2).toUpperCase();

function Icon({ children, size = 18 }) {
  return <span className="icon" style={{ width: size, height: size }} aria-hidden="true">{children}</span>;
}

export default function App() {
  const [user, setUser] = useState(readStoredUser);
  const [view, setView] = useState("tutors");
  const [authMode, setAuthMode] = useState("login");
  const [authOpen, setAuthOpen] = useState(false);
  const [tutors, setTutors] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [subject, setSubject] = useState("");
  const [availability, setAvailability] = useState("Any time");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [bookings, setBookings] = useState([]);
  const [analytics, setAnalytics] = useState([]);

  async function loadTutors(query = search, subjectFilter = subject) {
    setLoading(true); setError("");
    try {
      const queryText = subjectFilter || query;
      const path = queryText ? `/tutors/matching?subject=${encodeURIComponent(queryText)}&page=1&limit=100` : `/tutors?page=1&limit=100`;
      const data = await api(path);
      setTutors(data.items || []);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  async function loadBookings() {
    if (!user) return;
    try { const data = await api("/sessions?page=1&limit=100"); setBookings(data.items || []); }
    catch (err) { setError(err.message); }
  }

  async function loadAnalytics() {
    try { setAnalytics(await api("/analytics/sessions-per-subject")); }
    catch (err) { setError(err.message); }
  }

  useEffect(() => { loadTutors("", ""); loadAnalytics(); }, []);
  useEffect(() => { loadBookings(); }, [user]);

  async function submitAuth(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await api(`/auth/${authMode}`, { method: "POST", body: JSON.stringify(data) });
      localStorage.setItem("token", result.token); localStorage.setItem("user", JSON.stringify(result.user));
      setUser(result.user); setAuthOpen(false); setNotice(`Welcome, ${result.user.name}`);
    } catch (err) { setError(err.message); }
  }

  function logout() {
    localStorage.removeItem("token"); localStorage.removeItem("user"); setUser(null); setBookings([]); setNotice("Signed out successfully");
  }

  async function bookTutor(tutorId, sessionTime) {
    if (!user) { setAuthMode("login"); setAuthOpen(true); return; }
    if (user.role !== "student") { setError("Only student accounts can book sessions."); return; }
    try {
      await api("/sessions", { method: "POST", body: JSON.stringify({ tutorId, sessionTime, durationMinutes: 60 }) });
      setNotice("Session booked successfully."); setError(""); await loadBookings();
    } catch (err) { setError(err.message); }
  }

  async function cancelBooking(id) {
    try { await api(`/sessions/${id}`, { method: "DELETE" }); setNotice("Session cancelled."); await loadBookings(); }
    catch (err) { setError(err.message); }
  }

  async function createProfile(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api("/tutors", { method: "POST", body: JSON.stringify({ subject: data.subject, availability: data.availability.split(",").map((v) => v.trim()).filter(Boolean) }) });
      setNotice("Tutor profile published."); setView("tutors"); await loadTutors("", "");
    } catch (err) { setError(err.message); }
  }

  const filtered = useMemo(() => tutors.filter((tutor) => {
    const term = `${tutor.name} ${tutor.subject}`.toLowerCase();
    return term.includes(search.toLowerCase()) && (!subject || tutor.subject.toLowerCase().includes(subject.toLowerCase()));
  }), [tutors, search, subject]);

  const subjects = ["Mathematics", "Biology", "Chemistry", "Physics", "English", "History", "Computer Science"];

  return <div className="app">
    <aside className="sidebar">
      <button className="brand" onClick={() => { setView("tutors"); setSelected(null); }}>
        <span className="brand-mark">S</span><span>StudyCircle</span>
      </button>
      <nav>
        <button className={view === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => { setView("dashboard"); loadAnalytics(); }}><Icon>▦</Icon><span>Dashboard</span></button>
        <button className={view === "tutors" && !selected ? "nav-item active" : "nav-item"} onClick={() => { setView("tutors"); setSelected(null); }}><Icon>◎</Icon><span>Find tutors</span></button>
        <button className={view === "sessions" ? "nav-item active" : "nav-item"} onClick={() => { setView("sessions"); loadBookings(); }}><Icon>▣</Icon><span>My sessions</span>{bookings.length > 0 && <b>{bookings.length}</b>}</button>
        <button className={view === "analytics" ? "nav-item active" : "nav-item"} onClick={() => { setView("analytics"); loadAnalytics(); }}><Icon>⌁</Icon><span>Analytics</span></button>
        {user?.role === "tutor" && <button className={view === "profile" ? "nav-item active" : "nav-item"} onClick={() => setView("profile")}><Icon>◉</Icon><span>Tutor profile</span></button>}
      </nav>
      <div className="sidebar-bottom">
        <button className="nav-item"><Icon>?</Icon><span>Help center</span></button>
        <button className="nav-item"><Icon>⚙</Icon><span>Settings</span></button>
      </div>
    </aside>

    <div className="workspace">
      <header className="topbar">
        <button className="mobile-menu" onClick={() => document.querySelector(".sidebar")?.classList.toggle("open")}>☰</button>
        <div className="top-search"><Icon>⌕</Icon><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => event.key === "Enter" && loadTutors(search, subject)} placeholder="Search tutors or subjects" /></div>
        <div className="top-actions">
          <button className="icon-button" title="Notifications">♢<i /></button>
          {user ? <><button className="user-menu" onClick={() => setView("sessions")}><span className="avatar small">{initials(user.name)}</span><span><strong>{user.name}</strong><small>{user.role}</small></span><b>⌄</b></button><button className="logout-button" onClick={logout}>Sign out</button></> : <><button className="text-button" onClick={() => { setAuthMode("login"); setAuthOpen(true); }}>Log in</button><button className="primary-button compact" onClick={() => { setAuthMode("signup"); setAuthOpen(true); }}>Create account</button></>}
        </div>
      </header>

      <main>
        {notice && <div className="toast success" role="status">✓ {notice}<button onClick={() => setNotice("")}>×</button></div>}
        {error && <div className="toast danger" role="alert">! {error}<button onClick={() => setError("")}>×</button></div>}

        {(view === "tutors" && !selected) && <>
          <section className="page-heading"><div><span className="eyebrow">TUTOR DIRECTORY</span><h1>Find the right tutor</h1><p>Learn with a subject expert, at a time that works for you.</p></div><button className="primary-button" onClick={() => document.querySelector(".search-wrap input")?.focus()}><span>⌕</span> Search tutors</button></section>
          <section className="filter-bar">
            <label><span>Subject</span><select value={subject} onChange={(event) => { setSubject(event.target.value); loadTutors(search, event.target.value); }}><option value="">All subjects</option>{subjects.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label><span>Availability</span><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option>Any time</option><option>Weekdays</option><option>Weekends</option><option>Evenings</option></select></label>
            <div className="search-wrap"><Icon>⌕</Icon><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or subject" /></div>
            <button className="filter-button" onClick={() => loadTutors(search, subject)}>Filters <b>3</b></button>
          </section>

          {loading ? <div className="state"><span className="spinner" /><strong>Loading tutors</strong></div>
            : filtered.length === 0 ? <div className="state"><span className="state-icon">◎</span><strong>No tutors found</strong><p>Try changing the subject or search term.</p><button className="secondary-button" onClick={() => { setSearch(""); setSubject(""); loadTutors("", ""); }}>Clear filters</button></div>
            : <div className="tutor-layout"><div className="tutor-list">
              <div className="list-heading"><div><strong>{filtered.length} tutors</strong><span>available near you</span></div><button className="sort-button" onClick={() => setTutors([...filtered].reverse())}>Sort: Recommended ▾</button></div>
              {filtered.map((tutor, index) => <article className="tutor-row" key={tutor._id}>
                <div className={`portrait tone-${index % 4}`}>{initials(tutor.name)}</div>
                <div className="tutor-info"><div className="name-line"><h3>{tutor.name}</h3><span className="verified">✓ Verified</span></div><span className="subject">{tutor.subject}</span><p>{tutor.availability?.length ? tutor.availability.join(" · ") : "Flexible availability"}</p><div className="meta"><span>★ 4.{8 - index % 3}</span><span>◎ 20+ students</span><span>▣ 1 hr sessions</span></div></div>
                <div className="tutor-price"><strong>$35<small>/hr</small></strong><button className="secondary-button" onClick={() => setSelected(tutor)}>View profile <span>›</span></button></div>
              </article>)}
            </div><aside className="promo-card"><span className="promo-kicker">LEARN TOGETHER</span><h2>Book your next session</h2><p>Choose a tutor, select a time, and build confidence one session at a time.</p><button onClick={() => setView("sessions")}>View my sessions <span>→</span></button></aside></div>}
        </>}

        {view === "tutors" && selected && <section className="detail-view">
          <button className="back-button" onClick={() => setSelected(null)}>‹ Back to tutors</button>
          <div className="detail-grid">
            <aside className="profile-card"><div className="portrait profile-portrait">{initials(selected.name)}</div><span className="verified">✓ Verified tutor</span><h1>{selected.name}</h1><span className="subject">{selected.subject}</span><div className="rating">★ 4.9 <small>(24 reviews)</small></div><button className="primary-button full" onClick={() => document.querySelector(".booking-times")?.scrollIntoView({ behavior: "smooth" })}>Request a lesson</button><button className="secondary-button full" onClick={() => setNotice("Message sent. The tutor will reply soon.")}>Send message</button></aside>
            <div className="detail-main"><div className="tabs"><button className="active">Availability</button><button onClick={() => setNotice("Biography profile content")}>Biography</button><button onClick={() => setNotice("Subjects and courses")}>Subjects</button><button onClick={() => setNotice("24 tutor reviews")}>Reviews</button></div>
              <div className="availability-heading"><div><span>Choose a time</span><h2>Available sessions</h2></div><button className="timezone-button">◷ Europe/London <b>⌄</b></button></div>
              <div className="booking-times">
                {["09:00 AM","09:30 AM","10:00 AM","10:30 AM","11:00 AM","11:30 AM","01:00 PM","01:30 PM","02:00 PM","02:30 PM","03:00 PM","03:30 PM"].map((time, index) => <button key={time} className={index === 3 ? "selected" : ""} onClick={() => bookTutor(selected._id, new Date(Date.now() + (index + 1) * 86_400_000).toISOString())}><span>{time}</span><small>60 min</small></button>)}
              </div>
              <div className="detail-action"><div><strong>Private tutoring session</strong><span>60 minutes · Online</span></div><button className="primary-button" onClick={() => bookTutor(selected._id, new Date(Date.now() + 86_400_000).toISOString())}>Book selected time</button></div>
            </div>
          </div>
        </section>}

        {view === "sessions" && <section className="content-page"><div className="page-heading"><div><span className="eyebrow">MY STUDY PLAN</span><h1>Upcoming sessions</h1></div><button className="primary-button" onClick={() => setView("tutors")}>Find a tutor</button></div>
          {bookings.length ? <div className="booking-list">{bookings.map((item) => <article key={item._id}><div className="portrait tone-1">{initials(item.tutorId?.name || "Tutor")}</div><div><strong>{item.tutorId?.name || "Tutor"}</strong><span>{item.tutorId?.subject}</span><time>{new Date(item.sessionTime).toLocaleString()}</time></div><span className="status">Confirmed</span><button className="secondary-button" onClick={() => cancelBooking(item._id)}>Cancel</button></article>)}</div> : <div className="state"><span className="state-icon">▣</span><strong>No sessions booked</strong><p>Find a tutor and choose a time to get started.</p><button className="primary-button" onClick={() => setView("tutors")}>Browse tutors</button></div>}
        </section>}

        {view === "dashboard" && <section className="content-page"><div className="page-heading"><div><span className="eyebrow">OVERVIEW</span><h1>Dashboard</h1></div><button className="primary-button" onClick={() => setView("tutors")}>Find a tutor</button></div><div className="stat-grid"><article><span>BOOKINGS</span><strong>{bookings.length}</strong><small>Upcoming sessions</small></article><article><span>TUTORS</span><strong>{tutors.length}</strong><small>Available tutors</small></article><article><span>SUBJECTS</span><strong>{subjects.length}</strong><small>Learning categories</small></article></div><div className="analytics-card"><h2>Sessions by subject</h2>{analytics.length ? analytics.map((item) => <div className="analytics-row" key={item.subject}><span>{item.subject}</span><div><i style={{ width: `${Math.max(12, item.sessions * 20)}%` }} /></div><strong>{item.sessions}</strong></div>) : <p>No session analytics yet.</p>}</div></section>}

        {view === "analytics" && <section className="content-page"><div className="page-heading"><div><span className="eyebrow">REPORTS</span><h1>Session analytics</h1></div><button className="secondary-button" onClick={loadAnalytics}>Refresh data</button></div><div className="analytics-card large"><h2>Sessions per subject</h2>{analytics.map((item) => <div className="analytics-row" key={item.subject}><span>{item.subject}</span><div><i style={{ width: `${Math.max(12, item.sessions * 25)}%` }} /></div><strong>{item.sessions}</strong></div>)}</div></section>}

        {view === "profile" && <section className="content-page"><div className="profile-form"><span className="eyebrow">TUTOR PROFILE</span><h1>Publish your tutor profile</h1><p>Add a subject and availability to appear in tutor search.</p><form onSubmit={createProfile}><label>Subject<input name="subject" required placeholder="e.g. Biology" /></label><label>Availability<input name="availability" placeholder="Weekday evenings, Saturday mornings" /></label><button className="primary-button full" type="submit">Publish profile</button></form></div></section>}
      </main>
    </div>

    {authOpen && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setAuthOpen(false)}><section className="auth-modal"><button className="modal-close" onClick={() => setAuthOpen(false)}>×</button><span className="eyebrow">STUDYCIRCLE</span><h1>{authMode === "signup" ? "Create your account" : "Welcome back"}</h1><p>{authMode === "signup" ? "Join your learning community." : "Sign in to continue."}</p><form onSubmit={submitAuth}>{authMode === "signup" && <label>Full name<input name="name" required /></label>}<label>Email address<input name="email" type="email" required /></label><label>Password<input name="password" type="password" minLength="8" required /></label>{authMode === "signup" && <label>Account role<select name="role"><option value="student">Student</option><option value="tutor">Tutor</option></select></label>}<button className="primary-button full" type="submit">{authMode === "signup" ? "Create account" : "Log in"}</button></form>{error && <div className="form-error">{error}</div>}<button className="mode-switch" onClick={() => { setAuthMode(authMode === "signup" ? "login" : "signup"); setError(""); }}>{authMode === "signup" ? "Already have an account? Log in" : "New here? Create an account"}</button></section></div>}
  </div>;
}
