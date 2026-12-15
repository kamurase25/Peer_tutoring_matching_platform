import { useEffect, useMemo, useState } from "react";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:4000").replace(/\/+$/, "");
const API = API_BASE.endsWith("/api") ? API_BASE : `${API_BASE}/api`;
const readStoredUser = () => { try { return JSON.parse(localStorage.getItem("user")); } catch { return null; } };
const readPreferences = () => {
  try {
    const stored = JSON.parse(localStorage.getItem("studyCirclePreferences") || "{}");
    return {
      compactView: stored.compactView === true,
      showRatings: stored.showRatings !== false,
      defaultSessionDuration: [30, 60, 90, 120].includes(stored.defaultSessionDuration) ? stored.defaultSessionDuration : 60
    };
  } catch {
    return { compactView: false, showRatings: true, defaultSessionDuration: 60 };
  }
};

const helpArticles = [
  { question: "How do I book a tutor?", answer: "Open Find tutors, choose a tutor profile, select an available time, and confirm the booking. You need a student account to book." },
  { question: "What if the tutor is already booked?", answer: "The platform prevents overlapping sessions and shows a message if the selected time is no longer available. Choose a different time and try again." },
  { question: "How do I cancel a session?", answer: "Open My sessions and use the Cancel button beside the booking. Only the student or tutor who owns that session can cancel it." },
  { question: "How do I publish a tutor profile?", answer: "Create or sign in to a tutor account, then open Tutor profile from the sidebar to add your subject and availability." },
  { question: "Can a tutor account book lessons?", answer: "Booking is restricted to student accounts. Tutor accounts can publish a profile and manage their own sessions." }
];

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
const formatFRW = (amount = 35000) => `${new Intl.NumberFormat("en-RW").format(amount)} FRW`;

function Icon({ children, size = 18 }) {
  return <span className="icon" style={{ width: size, height: size }} aria-hidden="true">{children}</span>;
}

export default function App() {
  const [user, setUser] = useState(readStoredUser);
  const [view, setView] = useState("tutors");
  const [authMode, setAuthMode] = useState("login");
  const [authOpen, setAuthOpen] = useState(false);
  const [preferences, setPreferences] = useState(readPreferences);
  const [helpSearch, setHelpSearch] = useState("");
  const [tutors, setTutors] = useState([]);
  const [tutorProfile, setTutorProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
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

  async function openTutorProfile() {
    setView("profile");
    setProfileLoading(true);
    try {
      const data = await api("/tutors/mine");
      setTutorProfile(data.profile);
    } catch (err) {
      setError(err.message);
    } finally {
      setProfileLoading(false);
    }
  }

  function updatePreference(key, value) {
    const next = { ...preferences, [key]: value };
    localStorage.setItem("studyCirclePreferences", JSON.stringify(next));
    setPreferences(next);
    setNotice("Settings saved on this device.");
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
      await api("/sessions", { method: "POST", body: JSON.stringify({ tutorId, sessionTime, durationMinutes: preferences.defaultSessionDuration }) });
      setNotice("Session booked successfully."); setError(""); await loadBookings();
    } catch (err) { setError(err.message); }
  }

  async function cancelBooking(id) {
    try { await api(`/sessions/${id}`, { method: "DELETE" }); setNotice("Session cancelled."); await loadBookings(); }
    catch (err) { setError(err.message); }
  }

  async function saveProfile(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const profileData = {
        subject: data.subject,
        availability: data.availability.split(",").map((v) => v.trim()).filter(Boolean),
        hourlyRate: Number(data.hourlyRate)
      };
      const profile = await api(tutorProfile ? `/tutors/${tutorProfile._id}` : "/tutors", {
        method: tutorProfile ? "PATCH" : "POST",
        body: JSON.stringify(profileData)
      });
      setTutorProfile(profile);
      setNotice(tutorProfile ? "Tutor profile updated." : "Tutor profile published.");
      setView("tutors"); await loadTutors("", "");
    } catch (err) { setError(err.message); }
  }

  const filtered = useMemo(() => tutors.filter((tutor) => {
    const term = `${tutor.name} ${tutor.subject}`.toLowerCase();
    return term.includes(search.toLowerCase()) && (!subject || tutor.subject.toLowerCase().includes(subject.toLowerCase()));
  }), [tutors, search, subject]);

  const subjects = ["Mathematics", "Biology", "Chemistry", "Physics", "English", "History", "Computer Science"];

  const visibleHelpArticles = helpArticles.filter((item) => `${item.question} ${item.answer}`.toLowerCase().includes(helpSearch.toLowerCase()));

  return <div className={`app${preferences.compactView ? " compact-view" : ""}`}>
    <aside className="sidebar">
      <button className="brand" onClick={() => { setView("tutors"); setSelected(null); }}>
        <span className="brand-mark">S</span><span>StudyCircle</span>
      </button>
      <nav>
        <button className={view === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => { setView("dashboard"); loadAnalytics(); }}><Icon>▦</Icon><span>Dashboard</span></button>
        <button className={view === "tutors" && !selected ? "nav-item active" : "nav-item"} onClick={() => { setView("tutors"); setSelected(null); }}><Icon>◎</Icon><span>Find tutors</span></button>
        <button className={view === "sessions" ? "nav-item active" : "nav-item"} onClick={() => { setView("sessions"); loadBookings(); }}><Icon>▣</Icon><span>My sessions</span>{bookings.length > 0 && <b>{bookings.length}</b>}</button>
        <button className={view === "analytics" ? "nav-item active" : "nav-item"} onClick={() => { setView("analytics"); loadAnalytics(); }}><Icon>⌁</Icon><span>Analytics</span></button>
        {user?.role === "tutor" && <button className={view === "profile" ? "nav-item active" : "nav-item"} onClick={openTutorProfile}><Icon>◉</Icon><span>Tutor profile</span></button>}
      </nav>
      <div className="sidebar-bottom">
        <button className={view === "help" ? "nav-item active" : "nav-item"} onClick={() => { setView("help"); setHelpSearch(""); }}><Icon>?</Icon><span>Help center</span></button>
        <button className={view === "settings" ? "nav-item active" : "nav-item"} onClick={() => setView("settings")}><Icon>⚙</Icon><span>Settings</span></button>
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
                <div className="tutor-info"><div className="name-line"><h3>{tutor.name}</h3><span className="verified">✓ Verified</span></div><span className="subject">{tutor.subject}</span><p>{tutor.availability?.length ? tutor.availability.join(" · ") : "Flexible availability"}</p><div className="meta">{preferences.showRatings && <span>★ 4.{8 - index % 3}</span>}<span>◎ 20+ students</span><span>▣ 1 hr sessions</span></div></div>
                <div className="tutor-price"><strong>{formatFRW(tutor.hourlyRate ?? 35000)}<small>/hr</small></strong><button className="secondary-button" onClick={() => setSelected(tutor)}>View profile <span>›</span></button></div>
              </article>)}
            </div><aside className="promo-card"><span className="promo-kicker">LEARN TOGETHER</span><h2>Book your next session</h2><p>Choose a tutor, select a time, and build confidence one session at a time.</p><button onClick={() => setView("sessions")}>View my sessions <span>→</span></button></aside></div>}
        </>}

        {view === "tutors" && selected && <section className="detail-view">
          <button className="back-button" onClick={() => setSelected(null)}>‹ Back to tutors</button>
          <div className="detail-grid">
            <aside className="profile-card"><div className="portrait profile-portrait">{initials(selected.name)}</div><span className="verified">✓ Verified tutor</span><h1>{selected.name}</h1><span className="subject">{selected.subject}</span><div className="rating">★ 4.9 <small>(24 reviews)</small></div><div className="tutor-profile-rate">{formatFRW(selected.hourlyRate ?? 35000)} / hour</div><button className="primary-button full" onClick={() => document.querySelector(".booking-times")?.scrollIntoView({ behavior: "smooth" })}>Request a lesson</button><button className="secondary-button full" onClick={() => setNotice("Message sent. The tutor will reply soon.")}>Send message</button></aside>
            <div className="detail-main"><div className="tabs"><button className="active">Availability</button><button onClick={() => setNotice("Biography profile content")}>Biography</button><button onClick={() => setNotice("Subjects and courses")}>Subjects</button><button onClick={() => setNotice("24 tutor reviews")}>Reviews</button></div>
              <div className="availability-heading"><div><span>Choose a time</span><h2>Available sessions</h2></div><button className="timezone-button">◷ Europe/London <b>⌄</b></button></div>
              <div className="booking-times">
                {["09:00 AM","09:30 AM","10:00 AM","10:30 AM","11:00 AM","11:30 AM","01:00 PM","01:30 PM","02:00 PM","02:30 PM","03:00 PM","03:30 PM"].map((time, index) => <button key={time} className={index === 3 ? "selected" : ""} onClick={() => bookTutor(selected._id, new Date(Date.now() + (index + 1) * 86_400_000).toISOString())}><span>{time}</span><small>60 min</small></button>)}
              </div>
              <div className="detail-action"><div><strong>Private tutoring session</strong><span>60 minutes · Online · {formatFRW(selected.hourlyRate ?? 35000)}</span></div><button className="primary-button" onClick={() => bookTutor(selected._id, new Date(Date.now() + 86_400_000).toISOString())}>Book selected time</button></div>
            </div>
          </div>
        </section>}

        {view === "sessions" && <section className="content-page"><div className="page-heading"><div><span className="eyebrow">MY STUDY PLAN</span><h1>Upcoming sessions</h1></div><button className="primary-button" onClick={() => setView("tutors")}>Find a tutor</button></div>
          {bookings.length ? <div className="booking-list">{bookings.map((item) => <article key={item._id}><div className="portrait tone-1">{initials(item.tutorId?.name || "Tutor")}</div><div><strong>{item.tutorId?.name || "Tutor"}</strong><span>{item.tutorId?.subject}</span><time>{new Date(item.sessionTime).toLocaleString()}</time></div><span className="status">Confirmed</span><button className="secondary-button" onClick={() => cancelBooking(item._id)}>Cancel</button></article>)}</div> : <div className="state"><span className="state-icon">▣</span><strong>No sessions booked</strong><p>Find a tutor and choose a time to get started.</p><button className="primary-button" onClick={() => setView("tutors")}>Browse tutors</button></div>}
        </section>}

        {view === "dashboard" && <section className="content-page"><div className="page-heading"><div><span className="eyebrow">OVERVIEW</span><h1>Dashboard</h1></div><button className="primary-button" onClick={() => setView("tutors")}>Find a tutor</button></div><div className="stat-grid"><article><span>BOOKINGS</span><strong>{bookings.length}</strong><small>Upcoming sessions</small></article><article><span>TUTORS</span><strong>{tutors.length}</strong><small>Available tutors</small></article><article><span>SUBJECTS</span><strong>{subjects.length}</strong><small>Learning categories</small></article></div><div className="analytics-card"><h2>Sessions by subject</h2>{analytics.length ? analytics.map((item) => <div className="analytics-row" key={item.subject}><span>{item.subject}</span><div><i style={{ width: `${Math.max(12, item.sessions * 20)}%` }} /></div><strong>{item.sessions}</strong></div>) : <p>No session analytics yet.</p>}</div></section>}

        {view === "analytics" && <section className="content-page"><div className="page-heading"><div><span className="eyebrow">REPORTS</span><h1>Session analytics</h1></div><button className="secondary-button" onClick={loadAnalytics}>Refresh data</button></div><div className="analytics-card large"><h2>Sessions per subject</h2>{analytics.map((item) => <div className="analytics-row" key={item.subject}><span>{item.subject}</span><div><i style={{ width: `${Math.max(12, item.sessions * 25)}%` }} /></div><strong>{item.sessions}</strong></div>)}</div></section>}

        {view === "help" && <section className="content-page support-page">
          <div className="page-heading"><div><span className="eyebrow">STUDYCIRCLE SUPPORT</span><h1>Help center</h1><p>Quick answers to common tutoring and booking questions.</p></div><button className="primary-button" onClick={() => setView("tutors")}>Find a tutor</button></div>
          <div className="help-search"><Icon>⌕</Icon><input aria-label="Search help articles" value={helpSearch} onChange={(event) => setHelpSearch(event.target.value)} placeholder="Search help articles" /></div>
          <div className="help-layout">
            <section className="help-card"><h2>Frequently asked questions</h2>
              {visibleHelpArticles.length ? visibleHelpArticles.map((article) => <details className="help-item" key={article.question}><summary>{article.question}<span>+</span></summary><p>{article.answer}</p></details>)
                : <div className="help-empty">No help articles match “{helpSearch}”. Try searching for booking, tutor, or account.</div>}
            </section>
            <aside className="help-card help-shortcuts"><h2>Quick links</h2><button onClick={() => setView("tutors")}>Browse tutors <span>→</span></button><button onClick={() => user ? setView("sessions") : (setAuthMode("login"), setAuthOpen(true))}>My sessions <span>→</span></button><button onClick={() => user?.role === "tutor" ? openTutorProfile() : (setAuthMode("signup"), setAuthOpen(true))}>Tutor account <span>→</span></button></aside>
          </div>
        </section>}

        {view === "settings" && <section className="content-page settings-page">
          <div className="page-heading"><div><span className="eyebrow">PREFERENCES</span><h1>Settings</h1><p>Customize how StudyCircle looks and books your sessions.</p></div></div>
          <div className="settings-layout">
            <section className="settings-card"><h2>Display</h2>
              <div className="setting-row"><div><strong>Compact tutor list</strong><p>Show tutor cards with less spacing.</p></div><button type="button" className={`setting-switch${preferences.compactView ? " on" : ""}`} role="switch" aria-checked={preferences.compactView} aria-label="Compact tutor list" onClick={() => updatePreference("compactView", !preferences.compactView)}><span /></button></div>
              <div className="setting-row"><div><strong>Show tutor ratings</strong><p>Display rating details on tutor cards.</p></div><button type="button" className={`setting-switch${preferences.showRatings ? " on" : ""}`} role="switch" aria-checked={preferences.showRatings} aria-label="Show tutor ratings" onClick={() => updatePreference("showRatings", !preferences.showRatings)}><span /></button></div>
            </section>
            <section className="settings-card"><h2>Booking</h2><div className="setting-row duration-setting"><div><strong>Default session length</strong><p>Used when you book a tutor.</p></div><select value={preferences.defaultSessionDuration} onChange={(event) => updatePreference("defaultSessionDuration", Number(event.target.value))}><option value={30}>30 minutes</option><option value={60}>60 minutes</option><option value={90}>90 minutes</option><option value={120}>120 minutes</option></select></div></section>
            <section className="settings-card account-settings"><h2>Account</h2>{user ? <div className="account-summary"><span className="avatar">{initials(user.name)}</span><div><strong>{user.name}</strong><p>{user.email}</p><span className="subject">{user.role} account</span></div></div> : <div className="account-summary"><div><strong>Not signed in</strong><p>Sign in to manage your sessions and tutor profile.</p></div><button className="secondary-button" onClick={() => { setAuthMode("login"); setAuthOpen(true); }}>Log in</button></div>}</section>
          </div>
        </section>}

        {view === "profile" && <section className="content-page"><div className="profile-form"><span className="eyebrow">TUTOR PROFILE</span><h1>{tutorProfile ? "Edit your tutor profile" : "Publish your tutor profile"}</h1><p>Add your subject, availability, and hourly price in FRW.</p>{profileLoading ? <div className="state"><span className="spinner" /><strong>Loading your profile</strong></div> : <form key={tutorProfile?._id || "new-profile"} onSubmit={saveProfile}><label>Subject<input name="subject" required defaultValue={tutorProfile?.subject || ""} placeholder="e.g. Biology" /></label><label>Availability<input name="availability" defaultValue={tutorProfile?.availability?.join(", ") || ""} placeholder="Weekday evenings, Saturday mornings" /></label><label>Hourly price (FRW)<input name="hourlyRate" type="number" min="1" step="1" required defaultValue={tutorProfile?.hourlyRate ?? 35000} /></label><button className="primary-button full" type="submit">{tutorProfile ? "Save profile" : "Publish profile"}</button></form>}</div></section>}
      </main>
    </div>

    {authOpen && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setAuthOpen(false)}><section className="auth-modal"><button className="modal-close" onClick={() => setAuthOpen(false)}>×</button><span className="eyebrow">STUDYCIRCLE</span><h1>{authMode === "signup" ? "Create your account" : "Welcome back"}</h1><p>{authMode === "signup" ? "Join your learning community." : "Sign in to continue."}</p><form onSubmit={submitAuth}>{authMode === "signup" && <label>Full name<input name="name" required /></label>}<label>Email address<input name="email" type="email" required /></label><label>Password<input name="password" type="password" minLength="8" required /></label>{authMode === "signup" && <label>Account role<select name="role"><option value="student">Student</option><option value="tutor">Tutor</option></select></label>}<button className="primary-button full" type="submit">{authMode === "signup" ? "Create account" : "Log in"}</button></form>{error && <div className="form-error">{error}</div>}<button className="mode-switch" onClick={() => { setAuthMode(authMode === "signup" ? "login" : "signup"); setError(""); }}>{authMode === "signup" ? "Already have an account? Log in" : "New here? Create an account"}</button></section></div>}
  </div>;
}
