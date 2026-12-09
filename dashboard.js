
function safeCreateIcons() {
    try {
        if (window.lucide && typeof lucide.createIcons === 'function') {
            lucide.createIcons();
        }
    } catch (e) {
        console.warn('Lucide icon render error:', e);
    }
}

// ESPNcricinfo Match Center Live Dashboard JavaScript Engine

let appState = {
    matches: [],
    categories: { live: [], recent: [], upcoming: [] },
    selectedLeagueId: null,
    selectedEventId: null,
    selectedSeriesFilter: null,
    currentMatchData: null,
    activeCategory: 'all',
    activeTab: 'live',
    activeInningsKey: '1',
    commFilter: 'all',
    searchQuery: '',
    countdown: 10,
    intervalId: null,
    charts: {
        partnerships: null,
        runShare: null
    },
    activePlatformView: 'live',
    newsArticles: [],
    currentNewsCategory: 'all',
    teamsList: [],
    rankingsData: null,
    activeRankFormat: 'test',
    activeRankCategory: 'teams'
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initTheme();
        initApp();
    });
} else {
    initTheme();
    initApp();
}

function initTheme() {
    const savedTheme = localStorage.getItem('cricinfo_theme') || 'light';
    if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark');
        document.documentElement.classList.remove('light');
    } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
    }

    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            const isDark = document.documentElement.classList.contains('dark');
            if (isDark) {
                document.documentElement.classList.remove('dark');
                document.documentElement.classList.add('light');
                localStorage.setItem('cricinfo_theme', 'light');
            } else {
                document.documentElement.classList.add('dark');
                document.documentElement.classList.remove('light');
                localStorage.setItem('cricinfo_theme', 'dark');
            }
            if (appState.currentMatchData) {
                renderAnalyticsTab(appState.currentMatchData);
            }
        });
    }
}

// ============================================================
// REAL-TIME CRICKET NOTIFICATION SYSTEM (POINTS 2 & 4)
// ============================================================

function initNotificationSystem() {
    if (!('Notification' in window)) return;

    if (Notification.permission === 'granted') {
        checkImportantMatchNotifications();
    } else if (Notification.permission === 'default') {
        const dismissed = localStorage.getItem('sd_notif_banner_dismissed');
        const now = Date.now();
        if (!dismissed || (now - parseInt(dismissed, 10)) > 24 * 60 * 60 * 1000) {
            showNotificationPromptBanner();
        }
    }
}

function showNotificationPromptBanner() {
    if (document.getElementById('sd-notif-prompt-banner')) return;
    const banner = document.createElement('div');
    banner.id = 'sd-notif-prompt-banner';
    banner.className = 'fixed bottom-20 md:bottom-6 left-4 right-4 md:left-auto md:right-6 md:max-w-md z-50 p-4 rounded-2xl bg-gradient-to-r from-emerald-900/95 via-gray-900/95 to-dark-900/95 border border-emerald-500/50 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 text-white transition-all transform animate-in slide-in-from-bottom duration-300';
    banner.innerHTML = `
        <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0 text-emerald-400">
                <i data-lucide="bell-ring" class="w-5 h-5 animate-bounce"></i>
            </div>
            <div class="min-w-0">
                <h5 class="text-xs font-black uppercase tracking-wider text-emerald-400">Live Cricket Alerts</h5>
                <p class="text-[11px] text-slate-300 leading-tight">Get instant alerts for India matches, Playing XI announcements & close finishes!</p>
            </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
            <button id="sd-notif-allow-btn" class="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-dark-900 text-xs font-black tracking-wide shadow-md transition active:scale-95 cursor-pointer">
                Allow
            </button>
            <button id="sd-notif-dismiss-btn" class="p-1.5 rounded-xl text-slate-400 hover:text-white transition cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
            </button>
        </div>
    `;
    document.body.appendChild(banner);
    safeCreateIcons();

    document.getElementById('sd-notif-allow-btn')?.addEventListener('click', async () => {
        banner.remove();
        try {
            const permission = await Notification.requestPermission();
            if (permission === 'granted') {
                sendNotificationAlert(
                    '⚡ Cricket Alerts Enabled!',
                    'You will receive instant updates for India matches, Playing XI announcements and thrilling finishes.',
                    'sd-welcome',
                    '/'
                );
                checkImportantMatchNotifications();
            }
        } catch(e) {}
    });

    document.getElementById('sd-notif-dismiss-btn')?.addEventListener('click', () => {
        banner.remove();
        localStorage.setItem('sd_notif_banner_dismissed', Date.now().toString());
    });
}

function sendNotificationAlert(title, body, tag, url = '/') {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.ready.then(reg => {
                reg.showNotification(title, {
                    body: body,
                    icon: 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png',
                    badge: 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png',
                    tag: tag,
                    renotify: true,
                    data: { url: url }
                });
            });
        } else {
            new Notification(title, {
                body: body,
                icon: 'https://a.espncdn.com/i/teamlogos/cricket/500/6.png',
                tag: tag
            });
        }
    } catch(e) {
        console.warn("Notification send error:", e);
    }
}

function checkImportantMatchNotifications() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const matches = appState.matches || [];
    if (matches.length === 0) return;

    matches.forEach(m => {
        const mName = String(m.name || '').toLowerCase();
        const isIndia = mName.includes('india');
        const isLive = Boolean(m.isLive || (m.state && ['in', 'live'].includes(m.state.toLowerCase())));
        const matchId = String(m.id || '');

        // 1. Important Live Match Alert (Trigger once per live match)
        if (isLive) {
            const notifiedKey = `sd_notified_live_${matchId}`;
            if (!localStorage.getItem(notifiedKey)) {
                let isCrucial = isIndia;
                if (!isCrucial && m.rrr && parseFloat(m.rrr) > 8.5) isCrucial = true;

                if (isCrucial) {
                    sendNotificationAlert(
                        `🏏 Live: ${m.name}`,
                        `${m.status || 'Match is live.'} Tap to view real-time scorecard and commentary!`,
                        `live-${matchId}`,
                        `/match/${m.leagueId || '0'}/${matchId}`
                    );
                    localStorage.setItem(notifiedKey, Date.now().toString());
                }
            }
        }

        // 2. India Squad / Playing XI Announcement Notification (Point 4)
        if (isIndia) {
            checkIndiaSquadNotification(m);
        }
    });
}

function checkIndiaSquadNotification(m) {
    if (!m || !m.id) return;
    const matchId = String(m.id);
    const squadNotifiedKey = `sd_notified_india_squad_${matchId}`;
    if (localStorage.getItem(squadNotifiedKey)) return;

    const statusText = String(m.status || m.summary || '').toLowerCase();
    const hasTossOrXI = statusText.includes('elected to') || 
                        statusText.includes('opt to') || 
                        statusText.includes('won the toss') || 
                        statusText.includes('playing xi') || 
                        statusText.includes('lineup') ||
                        statusText.includes('squad');

    let hasPlaying11 = false;
    if (appState.currentMatchData && String(appState.currentMatchData.id) === matchId) {
        const sqs = appState.currentMatchData.squads || [];
        const indSq = sqs.find(s => String(s.teamName || '').toLowerCase().includes('india'));
        if (indSq && ((indSq.playingXI && indSq.playingXI.length >= 11) || (indSq.players && indSq.players.length >= 11))) {
            hasPlaying11 = true;
        }
    }

    if (hasTossOrXI || hasPlaying11) {
        sendNotificationAlert(
            `🇮🇳 Team India Playing XI / Squad Announced!`,
            `${m.name}: ${m.status || 'Playing 11 announced!'} Tap to view the official lineup & scorecard.`,
            `india-squad-${matchId}`,
            `/match/${m.leagueId || '0'}/${matchId}`
        );
        localStorage.setItem(squadNotifiedKey, Date.now().toString());
    }
}

function initApp() {
    setupTabs();
    setupFilters();
    setupSearch();
    setupRefresh();
    startPollingTimer();
    startUpcomingCountdowns();
    fetchMatches(false);
    fetchSeriesData();
    initNotificationSystem();

    // Check for SSR initial view or pathname-based hub route
    if (window.__INITIAL_VIEW__) {
        switchPlatformView(window.__INITIAL_VIEW__);
    } else {
        const cleanPath = window.location.pathname.replace(/^\/+|\/+$/g, '');
        if (cleanPath === 'rankings') {
            window.location.href = 'https://www.espncricinfo.com/rankings/content/page/211271.html';
            return;
        }
        if (['news', 'series', 'standings', 'teams', 'live-scores'].includes(cleanPath)) {
            switchPlatformView(cleanPath === 'live-scores' ? 'live' : (cleanPath === 'standings' ? 'series' : cleanPath));
        }
    }
}

async function fetchSeriesData() {
    try {
        const resp = await fetch('/api/series');
        if (resp.ok) {
            const data = await resp.json();
            appState.allSeriesData = data.series || [];
        }
    } catch(e) {}
}

// -------------------------------------------------------------
// API Data Fetching
// -------------------------------------------------------------

function isSecondXIMatch(m) {
    if (!m) return false;
    const l = String(m.leagueName || '').toLowerCase();
    const d = String(m.description || '').toLowerCase();
    const n = String(m.name || '').toLowerCase();
    const c1 = m.competitors && m.competitors[0] ? String(m.competitors[0].name || '').toLowerCase() : '';
    const c2 = m.competitors && m.competitors[1] ? String(m.competitors[1].name || '').toLowerCase() : '';
    const txt = `${l} ${d} ${n} ${c1} ${c2}`;
    return (
        txt.includes('second eleven') || 
        txt.includes('2nd eleven') || 
        txt.includes('second xi') || 
        txt.includes('2nd xi') || 
        txt.includes('2nd-xi') ||
        txt.includes('second-xi') ||
        txt.includes('county 2nd') ||
        txt.includes('county second xi') ||
        txt.includes('county 2nd xi') ||
        txt.includes('second 11') ||
        txt.includes('2nd 11') ||
        txt.includes('sec xi') ||
        txt.includes('sec 11') ||
        txt.includes('premier limited') ||
        txt.includes('sher-e-punjab') ||
        txt.includes('punjab t20')
    );
}

async function fetchMatches(silent = false) {
    const refreshIcon = document.getElementById('refresh-icon');
    if (refreshIcon) refreshIcon.classList.add('animate-spin');

    try {
        const resp = await fetch('/api/matches');
        if (!resp.ok) throw new Error('Network error fetching matches');
        const data = await resp.json();

        appState.matches = (data.matches || []).filter(m => !isSecondXIMatch(m));
        appState.categories = {
            live: ((data.categories && data.categories.live) || []).filter(m => !isSecondXIMatch(m)),
            recent: ((data.categories && data.categories.recent) || []).filter(m => !isSecondXIMatch(m)),
            upcoming: ((data.categories && data.categories.upcoming) || []).filter(m => !isSecondXIMatch(m))
        };

        // Update counts
        const liveCountElem = document.getElementById('live-count');
        if (liveCountElem) liveCountElem.textContent = (appState.categories.live || []).length;
        
        const countBadge = document.getElementById('match-count-badge');
        if (countBadge) countBadge.textContent = `${appState.matches.length} Matches`;

        // Always render match list immediately
        renderMatchList();

        // Intelligent Persistent Match Selection on Page Refresh/Reload
        let targetMatch = null;

        // Priority 1: Injected SSR initial match
        if (window.__INITIAL_MATCH__ && window.__INITIAL_MATCH__.eventId) {
            const initEid = String(window.__INITIAL_MATCH__.eventId);
            targetMatch = (appState.matches || []).find(m => String(m.id) === initEid);
            if (!targetMatch) {
                targetMatch = {
                    id: initEid,
                    leagueId: window.__INITIAL_MATCH__.leagueId || '0'
                };
            }
        }

        // Priority 2: Clean URL path (/match/:leagueId/:eventId or /match/:eventId)
        if (!targetMatch) {
            const pathMatch = window.location.pathname.match(/\/match\/(?:([0-9a-zA-Z_\-]+)\/)?([0-9a-zA-Z_\-]+)/);
            if (pathMatch) {
                const pathLeagueId = pathMatch[1] || '0';
                const pathEventId = pathMatch[2];
                targetMatch = (appState.matches || []).find(m => String(m.id) === String(pathEventId));
                if (!targetMatch && pathEventId) {
                    targetMatch = { id: pathEventId, leagueId: pathLeagueId };
                }
            }
        }

        // Priority 3: Legacy URL hash (#match-12345)
        if (!targetMatch) {
            const urlHash = window.location.hash || '';
            const matchHashMatch = urlHash.match(/#match-([a-zA-Z0-9_\-]+)/);
            if (matchHashMatch) {
                const hashEventId = matchHashMatch[1];
                targetMatch = (appState.matches || []).find(m => String(m.id) === String(hashEventId));
            }
        }
        
        // Priority 4: Stored match (only if on root path without other match specified)
        if (!targetMatch && (window.location.pathname === '/' || window.location.pathname === '') && !window.location.hash) {
            try {
                const savedMatchRaw = localStorage.getItem('sports_dynasty_selected_match');
                if (savedMatchRaw) {
                    const savedObj = JSON.parse(savedMatchRaw);
                    targetMatch = (appState.matches || []).find(m => String(m.id) === String(savedObj.eventId));
                }
            } catch(e) {}
        }

        const isMobile = isMobileLayoutActive();

        if (targetMatch && !appState.selectedEventId) {
            // Initial match selection on load/refresh if URL hash or stored match exists
            selectMatch(targetMatch.leagueId, targetMatch.id);
        } else if (!isMobile && appState.matches.length > 0 && !appState.selectedEventId) {
            // On Desktop, default to first live or top match if none selected
            const firstMatch = appState.categories.live.length > 0 ? appState.categories.live[0] : appState.matches[0];
            selectMatch(firstMatch.leagueId, firstMatch.id);
        } else if (isMobile && !targetMatch && !appState.selectedEventId) {
            // On Mobile home view, show carousel list and hide detail section until a match is clicked
            const carouselSec = document.getElementById('section-match-carousel');
            const detailSec = document.getElementById('section-match-detail');
            const backBar = document.getElementById('mobile-match-back-bar');
            if (carouselSec) carouselSec.classList.remove('hidden');
            if (detailSec) detailSec.classList.add('hidden');
            if (backBar) {
                backBar.classList.add('hidden');
                backBar.classList.remove('flex');
            }
        } else if (appState.selectedLeagueId && appState.selectedEventId && silent) {
            fetchMatchDetails(appState.selectedLeagueId, appState.selectedEventId, true);
        }
        checkImportantMatchNotifications();
    } catch (err) {
        console.error('Error fetching matches:', err);
    } finally {
        if (refreshIcon) {
            setTimeout(() => refreshIcon.classList.remove('animate-spin'), 400);
        }
    }
}

async function fetchMatchDetails(leagueId, eventId, silent = false, retryCount = 0) {
    const heroContent = document.getElementById('match-hero-content');
    const matchObj = (appState.matches || []).find(m => String(m.id) === String(eventId));

    // If we have match data in list, render hero immediately without showing spinner
    if (matchObj && heroContent && (!heroContent.querySelector('.hud-glass-panel') || heroContent.innerHTML.includes('animate-spin'))) {
        renderHeroBanner(matchObj);
    } else if (!silent && heroContent && !heroContent.querySelector('.hud-glass-panel')) {
        heroContent.innerHTML = `
            <div class="text-center py-10 text-slate-400">
                <div class="animate-spin inline-block w-7 h-7 border-2 border-[#059669] border-t-transparent rounded-full mb-2"></div>
                <p class="text-xs font-medium">Loading live Cricinfo match details & scorecard...</p>
            </div>
        `;
    }

    try {
        const resp = await fetch(`/api/match/${leagueId}/${eventId}`);
        if (!resp.ok) throw new Error('Failed to fetch match details');
        const data = await resp.json();

        // Merge with matchObj to ensure competitors and metadata are always present
        if (matchObj) {
            if (!data.competitors || data.competitors.length === 0) {
                data.competitors = matchObj.competitors;
            }
            if (!data.description) data.description = matchObj.description;
            if (!data.location) data.location = matchObj.location;
            if (!data.state) data.state = matchObj.state;
            if (!data.statusDetail) data.statusDetail = matchObj.statusDetail || matchObj.statusText;
            if (!data.title) data.title = matchObj.title;
        }

        appState.currentMatchData = data;

        // Sync rich detailed score from summary back into carousel match card
        if (data.competitors && appState.matches) {
            const mObj = appState.matches.find(x => String(x.id) === String(eventId));
            if (mObj && mObj.competitors) {
                let changed = false;
                data.competitors.forEach((sc, idx) => {
                    if (mObj.competitors[idx] && sc.score) {
                        const curScore = mObj.competitors[idx].score || '';
                        if (!curScore || curScore === '-' || (sc.score.includes('ov') && !curScore.includes('ov'))) {
                            mObj.competitors[idx].score = sc.score;
                            changed = true;
                        }
                    }
                });
                if (data.playerOfTheMatch && !mObj.playerOfTheMatch) {
                    mObj.playerOfTheMatch = data.playerOfTheMatch;
                    changed = true;
                }
                if (data.playerOfTheSeries && !mObj.playerOfTheSeries) {
                    mObj.playerOfTheSeries = data.playerOfTheSeries;
                    changed = true;
                }
                if (changed) renderMatchList();
            }
        }

        renderAllMatchDetails(data);
    } catch (err) {
        console.error('Error fetching match details:', err);
        if (retryCount < 2) {
            setTimeout(() => fetchMatchDetails(leagueId, eventId, true, retryCount + 1), 800);
            return;
        }
        if (matchObj) {
            renderHeroBanner(matchObj);
        } else if (heroContent) {
            heroContent.innerHTML = `
                <div class="text-center py-8 text-rose-500 text-xs">
                    <i data-lucide="alert-circle" class="w-6 h-6 mx-auto mb-2"></i>
                    <p>Unable to load match details. <button onclick="fetchMatchDetails('${leagueId}', '${eventId}')" class="text-emerald-500 underline font-bold ml-1 hover:text-emerald-400">Click to Retry</button></p>
                </div>
            `;
            safeCreateIcons();
        }
    }
}

function renderTeamLogo(name, logoUrl, customClass = 'w-5 h-5') {
    const cleanName = String(name || 'Team').replace(/[^a-zA-Z\s]/g, '').trim();
    const initials = cleanName.split(/\s+/).map(w => w[0]).join('').substring(0, 3).toUpperCase() || 'TM';
    const cleanLogo = (logoUrl && typeof logoUrl === 'string' && !logoUrl.includes('default-team-logo')) ? logoUrl : '';

    if (cleanLogo) {
        return `
            <div class="relative ${customClass} rounded-lg overflow-hidden shrink-0 bg-white dark:bg-dark-800 flex items-center justify-center border border-slate-200/80 dark:border-emerald-500/40 shadow-2xs">
                <img src="${cleanLogo}" 
                     alt="${cleanName}" 
                     class="w-full h-full object-contain p-0.5" 
                     onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />
                <div style="display:none;" class="w-full h-full bg-gradient-to-br from-emerald-600 to-teal-800 text-white font-black text-[9px] items-center justify-center select-none font-mono">
                    ${initials}
                </div>
            </div>
        `;
    }

    return `
        <div class="${customClass} rounded-lg bg-gradient-to-br from-emerald-600 to-teal-800 text-white font-black text-[9px] flex items-center justify-center border border-emerald-400/40 shadow-2xs shrink-0 select-none font-mono">
            ${initials}
        </div>
    `;
}

function matchTeamNameOrAbbr(teamName, teamAbbr, targetTeam) {
    if (!targetTeam) return false;
    const cleanTarget = String(targetTeam).replace(/\s*\([^)]*\)/g, '').toLowerCase().trim();
    const target = String(targetTeam).toLowerCase().trim();
    const tClean = target.replace(/[^a-z0-9]/g, '');
    const tCleanNoParen = cleanTarget.replace(/[^a-z0-9]/g, '');
    const tTokens = new Set(target.split(/[^a-z0-9]+/).filter(Boolean));

    const cleanName = String(teamName || '').replace(/\s*\([^)]*\)/g, '').toLowerCase().trim();
    const name = String(teamName || '').toLowerCase().trim();
    const nClean = name.replace(/[^a-z0-9]/g, '');
    const nCleanNoParen = cleanName.replace(/[^a-z0-9]/g, '');
    const abbr = String(teamAbbr || '').toLowerCase().trim();

    // 1. Exact match on normalized full name
    if (nClean && tClean && (nClean === tClean)) return true;
    if (nCleanNoParen && tCleanNoParen && (nCleanNoParen === tCleanNoParen)) return true;

    // 2. Exact match on abbreviation token
    const STOP_WORDS_SET = new Set([
        'team', 'club', 'cricket', 'mens', 'womens', 'men', 'women', 'under', 'zone',
        'npl', 'ipl', 'bbl', 'psl', 'cpl', 'bpl', 'csa', 't20', 'odi', 'test', 'cup',
        'kings', 'royals', 'warriors', 'titans', 'stars', 'lions', 'riders', 'super', 'knights',
        'challengers', 'sixers', 'strikers'
    ]);
    if (abbr && !STOP_WORDS_SET.has(abbr) && tTokens.has(abbr)) return true;

    // 3. Exact word boundary match for full team name
    if (cleanName && cleanName.length >= 4 && (new RegExp('\\b' + cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(target))) return true;

    // 4. Significant tokens match (> 3 characters, excluding stop words and generic nicknames)
    const nTokens = cleanName.split(/[^a-z0-9]+/).filter(w => w.length > 3 && !STOP_WORDS_SET.has(w));
    if (nTokens.length > 0 && nTokens.every(tok => tTokens.has(tok))) return true;

    return false;
}

function isBilateralSeries(matchData) {
    if (!matchData) return false;
    const leagueName = String(matchData.leagueName || '').toLowerCase();
    const seriesTitle = String(matchData.seriesTitle || '').toLowerCase();
    const desc = String(matchData.description || '').toLowerCase();
    const name = String(matchData.name || '').toLowerCase();
    const combined = `${leagueName} ${seriesTitle} ${desc} ${name}`.toLowerCase();

    // Multi-team tournament indicators (if present, NOT bilateral)
    const tournamentKeywords = [
        'cup', 'trophy', 'tri-series', 'quadrangular', 'championship', 
        'league', 'ipl', 'bbl', 'psl', 'cpl', 'hundred', 'vitality',
        'shield', 'division', 'games', 'world cup', 'asia cup', 'tournament',
        'provincial t20', 'csa domestic', 'president'
    ];
    for (const kw of tournamentKeywords) {
        if (combined.includes(kw)) {
            return false;
        }
    }

    // Explicit bilateral indicators
    if (combined.includes('tour of') || combined.includes(' in ') || combined.includes(' v ') || combined.includes(' vs ')) {
        return true;
    }

    return false;
}

function isTeamCurrentlyBatting(competitor, data) {
    if (!competitor) return false;
    const isLive = Boolean(data.state && (data.state.toLowerCase() === 'in' || data.state.toLowerCase() === 'live'));
    if (!isLive) return false;

    const s = String(competitor.score || '').toLowerCase();
    const compName = competitor.name || '';
    const compAbbr = competitor.abbr || '';

    // 1. If this competitor is chasing a target, they are batting in the 2nd Innings
    if (s.includes('target') || s.includes('need')) {
        return true;
    }

    // 2. Check currentInnings object from summary API
    if (data.currentInnings && data.currentInnings.teamName) {
        const innTeam = data.currentInnings.teamName;
        if (matchTeamNameOrAbbr(compName, compAbbr, innTeam)) return true;
        const innNum = String(data.currentInnings.inningsNumber || '');
        if (innNum === '2' && competitor.order === 2) return true;
        if (innNum === '1' && competitor.order === 1) return true;
    }

    // 3. In limited overs cricket, if competitor 1 completed 20 or 50 overs, they are NOT batting
    const isComp1 = (competitor.order === 1 || (data.competitors && data.competitors[0] === competitor));
    if (isComp1 && data.competitors && data.competitors.length > 1) {
        const otherScore = String(data.competitors[1].score || '').toLowerCase();
        const otherClean = cleanScoreString(otherScore);
        if (otherClean && otherClean !== '-' && (otherScore.includes('target') || (!otherScore.startsWith('0/0') && !otherScore.startsWith('0 (') && otherScore.includes('ov')))) {
            return false;
        }
    }

    // 4. Fallback from latest innings in scorecard:
    if (data.innings) {
        const intKeys = Object.keys(data.innings).filter(k => /^\d+$/.test(k)).map(Number);
        if (intKeys.length > 0) {
            const latestKey = String(Math.max(...intKeys));
            const latestInn = data.innings[latestKey];
            if (latestInn && latestInn.teamName) {
                const innTeam = latestInn.teamName;
                if (matchTeamNameOrAbbr(compName, compAbbr, innTeam)) return true;
                if (latestKey === '2' && competitor.order === 2) return true;
                if (latestKey === '1' && competitor.order === 1) return true;
            }
        }
    }

    // 5. If overs in score and competitor 1 when competitor 2 has not started
    if (s.includes('ov') && isComp1 && data.competitors && data.competitors.length > 1) {
        const otherScore = String(data.competitors[1].score || '').trim();
        if (!otherScore || otherScore === '-') {
            return true;
        }
    }

    return false;
}

function renderMultiInningsScoreHTML(scoreStr, isTeamBattingNow = false, isLiveMatch = false, crrStr = "", isSecondInnings = false) {
    const cleanStr = cleanScoreString(scoreStr);
    if (!cleanStr || cleanStr === '-' || (/^\s*\(?\s*\d+(?:\.\d+)?\s*(?:ov|overs)\s*\)?\s*$/i.test(cleanStr) && !cleanStr.includes('/'))) {
        return `
            <div class="bg-slate-100/90 dark:bg-dark-900/90 border border-slate-200 dark:border-emerald-500/30 rounded-lg px-2.5 py-1 shadow-2xs text-right shrink-0">
                <div class="font-mono font-bold text-xs sm:text-sm text-slate-400 dark:text-gray-500">Yet to bat</div>
            </div>
        `;
    }
    const crrBadge = (isTeamBattingNow && isLiveMatch && crrStr && crrStr !== '-' && crrStr !== '0.00')
        ? `<span class="inline-block text-[8px] sm:text-[9px] font-mono font-black text-emerald-800 dark:text-[#00ff88] bg-[#00ff88]/20 border border-[#00ff88]/50 px-1.5 py-0.2 rounded ml-1 tracking-normal select-none shadow-[0_0_8px_rgba(0,255,136,0.5)]">CRR ${crrStr}</span>`
        : '';

    if (cleanStr.includes('&')) {
        const parts = cleanStr.split('&');
        const inn1 = parts[0].trim();
        const inn2 = parts[1].trim();

        const inn1Label = isSecondInnings ? '2nd INN' : '1st INN';
        const inn2Label = isSecondInnings ? '4th INN' : '3rd INN';
        const inn2IsLive = isTeamBattingNow && isLiveMatch;

        return `
            <div class="flex items-center gap-1 sm:gap-1.5 text-right shrink-0">
                <!-- 1st/2nd Innings Glass Pod (Completed) -->
                <div class="bg-slate-100/90 dark:bg-dark-900/90 border border-slate-200/90 dark:border-emerald-500/30 rounded-lg px-2 py-0.5 sm:px-2.5 sm:py-1 shadow-2xs">
                    <div class="hero-inn-label text-[7.5px] sm:text-[8px] font-bold uppercase tracking-wider text-slate-400 dark:text-gray-400 flex items-center justify-end gap-1">
                        <span class="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 shrink-0"></span>
                        <span>${inn1Label}</span>
                    </div>
                    <div class="font-mono font-bold text-xs sm:text-sm text-slate-700 dark:text-gray-200 tracking-tight leading-tight">
                        ${inn1}
                    </div>
                </div>

                <!-- Divider Connector -->
                <div class="text-[9px] font-black px-1 py-0.2 rounded bg-emerald-500/10 text-emerald-600 dark:text-[#00ff88] border border-emerald-500/30 select-none shadow-2xs">
                    &
                </div>

                <!-- 3rd/4th Innings Pod (Active 3D Neon Pod if Live, Glass Pod if Completed) -->
                ${inn2IsLive ? `
                    <div class="bg-emerald-500/15 dark:bg-emerald-950/80 border-2 border-[#00ff88] rounded-lg px-2 sm:px-2.5 py-0.5 sm:py-1 shadow-[0_0_20px_rgba(0,255,136,0.5),inset_0_0_10px_rgba(0,255,136,0.2)] ring-1 ring-[#00ff88]/50">
                        <div class="hero-inn-label text-[7.5px] sm:text-[8px] font-bold uppercase tracking-wider text-emerald-800 dark:text-[#00ff88] flex items-center justify-end gap-1">
                            <span class="w-1.5 h-1.5 rounded-full bg-[#00ff88] shadow-[0_0_8px_#00ff88] animate-ping shrink-0"></span>
                            <span class="font-bold">${inn2Label} (LIVE)</span>
                            ${crrBadge}
                        </div>
                        <div class="digital-score-3d font-mono font-black text-sm sm:text-base md:text-lg text-emerald-800 dark:text-[#00ff88] drop-shadow-[0_0_12px_rgba(0,255,136,0.6)] tracking-tight leading-tight">
                            ${inn2}
                        </div>
                    </div>
                ` : `
                    <div class="bg-slate-100/90 dark:bg-dark-900/90 border border-slate-200/90 dark:border-emerald-500/30 rounded-lg px-2 py-0.5 sm:px-2.5 sm:py-1 shadow-2xs">
                        <div class="hero-inn-label text-[7.5px] sm:text-[8px] font-bold uppercase tracking-wider text-slate-400 dark:text-gray-400 flex items-center justify-end gap-1">
                            <span class="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-500 shrink-0"></span>
                            <span>${inn2Label}</span>
                        </div>
                        <div class="font-mono font-bold text-xs sm:text-sm text-slate-700 dark:text-gray-200 tracking-tight leading-tight">
                            ${inn2}
                        </div>
                    </div>
                `}
            </div>
        `;
    }

    const is2nd = isSecondInnings || cleanStr.toLowerCase().includes('target') || cleanStr.toLowerCase().includes('need');
    const innLabel = is2nd ? '2nd INN' : '1st INN';
    const innIsLive = isTeamBattingNow && isLiveMatch;

    return `
        <div class="${innIsLive ? 'bg-emerald-500/15 dark:bg-emerald-950/80 border-2 border-[#00ff88] shadow-[0_0_20px_rgba(0,255,136,0.5),inset_0_0_10px_rgba(0,255,136,0.2)] ring-1 ring-[#00ff88]/50' : 'bg-slate-100/90 dark:bg-dark-900/90 border border-slate-200/90 dark:border-emerald-500/30 shadow-2xs'} rounded-lg px-2.5 sm:px-3 py-1 sm:py-1.5 text-right shrink-0">
            <div class="hero-inn-label text-[7.5px] sm:text-[8px] font-bold uppercase tracking-wider ${innIsLive ? 'text-emerald-800 dark:text-[#00ff88]' : 'text-slate-400 dark:text-gray-400'} flex items-center justify-end gap-1">
                <span class="w-1.5 h-1.5 rounded-full ${innIsLive ? 'bg-[#00ff88] shadow-[0_0_8px_#00ff88] animate-ping' : 'bg-slate-400 dark:bg-slate-500'} shrink-0"></span>
                <span class="${innIsLive ? 'font-bold' : ''}">${innLabel} ${innIsLive ? '(LIVE)' : ''}</span>
                ${innIsLive ? crrBadge : ''}
            </div>
            <div class="${innIsLive ? 'digital-score-3d text-emerald-800 dark:text-[#00ff88] drop-shadow-[0_0_12px_rgba(0,255,136,0.6)]' : 'text-slate-800 dark:text-gray-100 font-bold'} font-mono text-base sm:text-lg md:text-xl tracking-tight leading-tight">
                ${cleanStr}
            </div>
        </div>
    `;
}

// -------------------------------------------------------------
// UI Rendering - Matches Sidebar List
// -------------------------------------------------------------

function escapeQuotes(str) {
    if (!str) return '';
    return String(str).replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

async function filterBySpecificSeries(seriesName, leagueId = '') {
    if (!seriesName) return;
    appState.selectedSeriesFilter = seriesName;
    appState.selectedSeriesLeagueId = leagueId;

    // Resolve leagueId if not provided directly
    if (!leagueId && appState.matches) {
        const sLower = seriesName.toLowerCase();
        const found = appState.matches.find(m => {
            const lName = (m.leagueName || '').toLowerCase();
            const sTitle = (m.seriesTitle || '').toLowerCase();
            return (lName && (lName.includes(sLower) || sLower.includes(lName))) ||
                   (sTitle && (sTitle.includes(sLower) || sLower.includes(sTitle)));
        });
        if (found && found.leagueId) {
            leagueId = found.leagueId;
            appState.selectedSeriesLeagueId = leagueId;
        }
    }

    renderMatchList();

    if (leagueId) {
        if (!appState.seriesMatchesCache) appState.seriesMatchesCache = {};
        if (!appState.seriesMatchesCache[leagueId]) {
            try {
                const resp = await fetch(`/api/series/${leagueId}/matches`);
                if (resp.ok) {
                    const data = await resp.json();
                    if (data.matches && data.matches.length > 0) {
                        appState.seriesMatchesCache[leagueId] = data.matches;
                        renderMatchList();
                    }
                }
            } catch(e) {
                console.warn("Failed to fetch series matches:", e);
            }
        }
    }
}

function clearSeriesFilter() {
    appState.selectedSeriesFilter = null;
    appState.selectedSeriesLeagueId = null;
    renderMatchList();
}

// ============================================================
// UPCOMING MATCHES - IST TIME FORMATTER & ANTICLOCKWISE TIMER
// ============================================================

function parseMatchDate(dateStr) {
    if (!dateStr) return null;
    try {
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return null;
        return d;
    } catch(e) {
        return null;
    }
}

function formatMatchTimeIST(dateStr) {
    const d = parseMatchDate(dateStr);
    if (!d) return 'Upcoming';

    try {
        const timeStr = d.toLocaleTimeString('en-US', {
            timeZone: 'Asia/Kolkata',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        });

        const now = new Date();
        const istDateStr = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
        const nowIstDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

        const nowIst = new Date(nowIstDateStr + 'T00:00:00');
        const matchIst = new Date(istDateStr + 'T00:00:00');
        const diffDays = Math.round((matchIst - nowIst) / (1000 * 60 * 60 * 24));

        if (diffDays === 0) {
            return `Today, ${timeStr} IST`;
        } else if (diffDays === 1) {
            return `Tomorrow, ${timeStr} IST`;
        } else {
            const datePart = d.toLocaleDateString('en-US', {
                timeZone: 'Asia/Kolkata',
                day: '2-digit',
                month: 'short'
            });
            return `${datePart}, ${timeStr} IST`;
        }
    } catch(e) {
        return 'Upcoming';
    }
}

function computeAnticlockwiseCountdown(dateStr) {
    const d = parseMatchDate(dateStr);
    if (!d) return { text: 'Upcoming', isLiveNow: false };

    const nowMs = Date.now();
    const diffMs = d.getTime() - nowMs;

    if (diffMs <= 0) {
        return { text: 'Starting Soon', isLiveNow: true };
    }

    const totalSec = Math.floor(diffMs / 1000);
    const sec = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const min = totalMin % 60;
    const totalHours = Math.floor(totalMin / 60);
    const hours = totalHours % 24;
    const days = Math.floor(totalHours / 24);

    const pad = (n) => String(n).padStart(2, '0');

    if (days > 0) {
        return { text: `${days}d ${pad(hours)}h ${pad(min)}m`, isLiveNow: false };
    }
    return { text: `${pad(hours)}h : ${pad(min)}m : ${pad(sec)}s`, isLiveNow: false };
}

let upcomingTimerInterval = null;
function startUpcomingCountdowns() {
    if (upcomingTimerInterval) return;
    upcomingTimerInterval = setInterval(() => {
        // Update countdown badges on match cards
        const badges = document.querySelectorAll('.upcoming-countdown-badge');
        badges.forEach(el => {
            const dateStr = el.getAttribute('data-match-date');
            if (dateStr) {
                const cd = computeAnticlockwiseCountdown(dateStr);
                const textEl = el.querySelector('.countdown-timer-text');
                if (textEl) {
                    textEl.textContent = cd.text;
                    if (cd.isLiveNow) {
                        el.classList.add('animate-pulse');
                    }
                }
            }
        });

        // Update countdown box on hero match banner
        const heroCd = document.querySelectorAll('.upcoming-hero-countdown');
        heroCd.forEach(el => {
            const dateStr = el.getAttribute('data-match-date');
            if (dateStr) {
                const cd = computeAnticlockwiseCountdown(dateStr);
                const textEl = el.querySelector('.countdown-hero-text');
                if (textEl) {
                    textEl.textContent = cd.isLiveNow ? 'Match Starting Soon' : `Starts in: ${cd.text}`;
                    if (cd.isLiveNow) {
                        el.classList.add('animate-pulse');
                    }
                }
            }
        });
    }, 1000);
}


// -------------------------------------------------------------
// CHASE EQUATION & REQUIRED RUN RATE (RRR) CALCULATION ENGINE
// -------------------------------------------------------------

function extractOrComputeChaseEquation(data, c1Score, c2Score, c1, c2) {
    if (!data) return null;
    const isTestMatch = Boolean(
        data.isTestMatch || 
        (data.currentInnings && data.currentInnings.isTestMatch) || 
        (data.description && /test|4-day|5-day|championship|shield|ranji/i.test(data.description))
    );
    if (isTestMatch) return null;

    const s1 = String(c1Score || '');
    const s2 = String(c2Score || '');
    const lead = String(data.leadSummary || data.statusDetail || '');

    let runsNeeded = null;
    let ballsLeft = null;
    let rrr = '';
    let target = null;
    let chasingTeam = '';

    // 1. Try to extract official equation directly from leadSummary (handles DLS, rain revisions, official match data)
    // Matches patterns like: "India need 22 runs from 126 balls (RRR: 1.05)" or "Need 102 runs in 233 balls"
    const leadMatch = lead.match(/(?:(.+?)\s+)?need\s+(\d+)\s+runs?(?:\s+(?:from|in|off)\s+(\d+)\s+balls?)?(?:\s*\((?:RRR:?\s*)?([\d\.]+)\))?/i);
    if (leadMatch) {
        if (leadMatch[1]) chasingTeam = leadMatch[1].trim();
        if (leadMatch[2]) runsNeeded = parseInt(leadMatch[2], 10);
        if (leadMatch[3]) ballsLeft = parseInt(leadMatch[3], 10);
        if (leadMatch[4]) rrr = leadMatch[4].trim();
    }

    if (!rrr) {
        const rrrMatch = lead.match(/RRR:\s*([\d\.]+)/i);
        if (rrrMatch) rrr = rrrMatch[1].trim();
    }

    // 2. Target extraction from strings
    const targetMatch = (s1 + ' ' + s2 + ' ' + lead).match(/target\s*(\d+)/i);
    if (targetMatch) {
        target = parseInt(targetMatch[1], 10);
    }

    const isSecondInnings = Boolean(
        target !== null ||
        runsNeeded !== null ||
        (data.innings && Object.keys(data.innings).length >= 2) ||
        s2.toLowerCase().includes('target') ||
        lead.toLowerCase().includes('need')
    );

    if (!isSecondInnings) return null;

    let chasingScoreStr = s2;
    let firstInningsScoreStr = s1;
    let chaserObj = c2;
    if (s1.toLowerCase().includes('target') && !s2.toLowerCase().includes('target')) {
        chasingScoreStr = s1;
        firstInningsScoreStr = s2;
        chaserObj = c1;
    }

    if (!chasingTeam && chaserObj) {
        chasingTeam = chaserObj.name || chaserObj.shortName || chaserObj.abbr || 'Batting Team';
    }

    const rChaserMatch = chasingScoreStr.match(/^(\d+)/);
    const runsScored = rChaserMatch ? parseInt(rChaserMatch[1], 10) : 0;

    if (target === null) {
        const r1M = firstInningsScoreStr.match(/^(\d+)/);
        if (r1M) {
            target = parseInt(r1M[1], 10) + 1;
        }
    }

    if (target !== null && runsNeeded === null) {
        runsNeeded = Math.max(0, target - runsScored);
    }

    // Flexible regex for current overs bowled & max overs:
    // Matches "(8.1/47 ov, target 135)", "(26/37 ov)", "(15.2/20 ov)", "(8.1 ov)"
    const ovMatch = chasingScoreStr.match(/\((\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?\s*ov/i);
    if (ovMatch && ballsLeft === null) {
        const curOv = parseFloat(ovMatch[1]);
        let maxOv = ovMatch[2] ? parseFloat(ovMatch[2]) : null;
        if (!maxOv) {
            const maxM = (firstInningsScoreStr + ' ' + (data.description || '')).match(/(?:\/|reduced\s+to\s*)(\d+(?:\.\d+)?)\s*ov/i);
            if (maxM) {
                maxOv = parseFloat(maxM[1]);
            } else if (firstInningsScoreStr.includes('/50') || (data.description && /odi|50/i.test(data.description))) {
                maxOv = 50;
            } else {
                maxOv = 20;
            }
        }
        const fullOv = Math.floor(curOv);
        const remB = Math.round((curOv - fullOv) * 10);
        const ballsBowled = fullOv * 6 + remB;
        const totalBalls = Math.round(maxOv * 6);
        ballsLeft = Math.max(0, totalBalls - ballsBowled);
    }

    if (!rrr && runsNeeded !== null && ballsLeft !== null && ballsLeft > 0) {
        rrr = (runsNeeded / (ballsLeft / 6.0)).toFixed(2);
    }

    return {
        isChase: true,
        chasingTeam,
        runsNeeded: runsNeeded !== null ? runsNeeded : 0,
        ballsLeft: ballsLeft !== null ? ballsLeft : 0,
        target: target || 0,
        rrr: rrr || '-',
        equationText: (runsNeeded !== null && ballsLeft !== null) ? `${runsNeeded} runs in ${ballsLeft} balls` : '',
        shortEquation: (runsNeeded !== null && ballsLeft !== null) ? `${runsNeeded} off ${ballsLeft}b` : ''
    };
}

function renderSingleMatchCard(m) {
    const isActive = (m.id === appState.selectedEventId);
    const isLive = m.isLive;
    const statusText = m.statusDetail || (isLive ? '● LIVE' : 'Scheduled');
    const isStumps = statusText.toLowerCase().includes('stumps') || statusText.toLowerCase().includes('tea') || statusText.toLowerCase().includes('lunch');

    const isMatchDone = Boolean(m.state && ['post', 'final', 'completed'].includes(m.state.toLowerCase()));
    const isUpcoming = Boolean(
        !isLive && !isMatchDone &&
        (m.state === 'pre' || 
         (m.statusDetail && (m.statusDetail.toLowerCase().includes('scheduled') || m.statusDetail.toLowerCase().includes('starts'))) ||
         (m.date && new Date(m.date).getTime() > Date.now()))
    );

    let statusClass = 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40';
    let displayStatus = statusText;

    if (isStumps) {
        statusClass = 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-400/60 dark:border-amber-600/70 shadow-xs font-black';
        displayStatus = statusText;
    } else if (isLive) {
        statusClass = 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60';
        displayStatus = '● LIVE';
    } else if (isMatchDone) {
        statusClass = 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-gray-300 border border-slate-200 dark:border-gray-700';
        displayStatus = m.statusDetail || 'Final';
    } else if (isUpcoming) {
        statusClass = 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 font-mono font-bold';
        displayStatus = m.date ? formatMatchTimeIST(m.date) : 'Upcoming';
    }

    const c1 = m.competitors && m.competitors[0] ? m.competitors[0] : { name: 'Team 1', score: '' };
    const c2 = m.competitors && m.competitors[1] ? m.competitors[1] : { name: 'Team 2', score: '' };

    let cardSummaryText = m.summary || m.statusDetail || '';
    if (isMatchDone) {
        if (m.statusDetail && !m.statusDetail.toLowerCase().includes('lead by') && !m.statusDetail.toLowerCase().includes('trail by')) {
            cardSummaryText = m.statusDetail;
        } else if (c1.isWinner) {
            cardSummaryText = `${c1.name} won`;
        } else if (c2.isWinner) {
            cardSummaryText = `${c2.name} won`;
        } else if (cardSummaryText.toLowerCase().includes('drawn') || (m.statusDetail && m.statusDetail.toLowerCase().includes('drawn'))) {
            cardSummaryText = 'Match drawn';
        } else {
            cardSummaryText = 'Match Completed';
        }
    }

    const seriesTitle = m.leagueName || (m.description ? m.description.split(',')[0].trim() : 'Series');
    const safeSeries = escapeQuotes(seriesTitle);

    let cardRRR = "";
    if (isLive && !m.isTestMatch) {
        const chaseCardInfo = extractOrComputeChaseEquation(m, c1.score, c2.score, c1, c2);
        if (chaseCardInfo && chaseCardInfo.rrr !== '-') {
            cardRRR = chaseCardInfo.rrr;
        }
    }

    return `
        <div onclick="selectMatch('${m.leagueId}', '${m.id}')" 
             class="match-card p-3 rounded-xl border border-slate-200 dark:border-gray-800 bg-white dark:bg-dark-800 cursor-pointer ${isActive ? 'active-match' : ''}">
            <div class="flex items-center justify-between gap-1.5 mb-1.5">
                <div onclick="event.stopPropagation(); filterBySpecificSeries('${safeSeries}', '${m.leagueId || ''}')" 
                     class="flex items-center gap-1 truncate max-w-[190px] cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition group/ser" 
                     title="View all ${seriesTitle} matches">
                    <span class="text-[10px] font-extrabold text-slate-600 dark:text-gray-300 group-hover/ser:text-emerald-600 dark:group-hover/ser:text-emerald-400 uppercase tracking-wider truncate group-hover/ser:underline">
                        ${seriesTitle}
                    </span>
                    <i data-lucide="chevron-right" class="w-3 h-3 text-slate-400 group-hover/ser:text-emerald-500 shrink-0 transition group-hover/ser:translate-x-0.5"></i>
                    ${m.inningsLabel ? `<span class="innings-pill text-[8px] px-1.5 py-0.2 rounded font-mono font-medium uppercase bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 shrink-0 select-none">${m.inningsLabel}</span>` : ''}
                </div>
                
                <div class="flex items-center gap-1.5 shrink-0">
                    ${!isBilateralSeries(m) ? `
                    <button onclick="event.stopPropagation(); viewMatchPointsTable('${m.leagueId}', '${m.id}')" 
                            class="card-points-btn flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[9.5px] font-black uppercase tracking-wider transition active:scale-95 cursor-pointer shadow-2xs"
                            title="View Tournament Points Table">
                        <i data-lucide="trophy" class="w-3 h-3 text-amber-500"></i>
                        <span>Points Table</span>
                    </button>
                    ` : ''}
                    <span class="text-[9px] px-1.5 py-0.5 rounded font-extrabold uppercase shrink-0 ${statusClass}">
                        ${displayStatus}
                    </span>
                </div>
            </div>

            <div class="space-y-1 text-xs">
                <div class="flex items-center justify-between">
                    <div class="flex items-center space-x-2 truncate">
                        ${renderTeamLogo(c1.name, c1.logo, 'w-5 h-5')}
                        <span class="font-bold text-slate-800 dark:text-gray-200 truncate ${c1.isWinner ? 'text-[#059669] dark:text-emerald-400' : ''}">${c1.name}</span>
                    </div>
                    <span class="match-team-score font-mono font-bold text-slate-900 dark:text-white text-right">${cleanScoreString(c1.score)}</span>
                </div>
                <div class="flex items-center justify-between">
                    <div class="flex items-center space-x-2 truncate">
                        ${renderTeamLogo(c2.name, c2.logo, 'w-5 h-5')}
                        <span class="font-bold text-slate-800 dark:text-gray-200 truncate ${c2.isWinner ? 'text-[#059669] dark:text-emerald-400' : ''}">${c2.name}</span>
                    </div>
                    <span class="match-team-score font-mono font-bold text-slate-900 dark:text-white text-right">${cleanScoreString(c2.score)}</span>
                </div>
            </div>

            ${isUpcoming ? `
                <div class="mt-2 pt-1.5 border-t border-slate-100 dark:border-gray-800/80 flex items-center justify-between text-[10.5px]">
                    <span class="text-slate-500 dark:text-gray-400 font-sans font-medium flex items-center gap-1 truncate max-w-[140px]" title="Match Time: ${formatMatchTimeIST(m.date)}">
                        <i data-lucide="clock" class="w-3.5 h-3.5 text-blue-500 shrink-0"></i>
                        <span class="font-mono text-[10px] font-bold text-slate-700 dark:text-gray-300 truncate">${formatMatchTimeIST(m.date)}</span>
                    </span>
                    <span class="upcoming-countdown-badge px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-black font-mono text-[10px] tracking-tight flex items-center gap-1.5 shrink-0" data-match-date="${m.date || ''}">
                        <svg class="w-3.5 h-3.5 text-amber-500 animate-spin-reverse shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                            <circle cx="12" cy="12" r="10" stroke-dasharray="60" stroke-dashoffset="15"></circle>
                            <polyline points="12 6 12 12 8 14"></polyline>
                        </svg>
                        <span class="countdown-timer-text">${computeAnticlockwiseCountdown(m.date).text}</span>
                    </span>
                </div>
            ` : (cardRRR ? `
                <div class="mt-2 pt-1.5 border-t border-slate-100 dark:border-gray-800/80 flex items-center justify-between text-[10px] font-mono font-bold">
                    <span class="text-rose-600 dark:text-[#ff4d6d] flex items-center gap-1 font-black">
                        <i data-lucide="target" class="w-3 h-3 text-rose-500 animate-pulse"></i> RRR: ${cardRRR}
                    </span>
                    ${m.crr ? `<span class="text-emerald-600 dark:text-emerald-400 font-bold">CRR: ${m.crr}</span>` : ''}
                </div>
            ` : (m.winProbability && (isLive || m.winProbability.isLive) ? `
                <div class="card-win-prob hidden md:flex mt-2 pt-1.5 border-t border-slate-100 dark:border-gray-800/80 items-center justify-between text-[10px] font-mono font-bold">
                    <span class="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <i data-lucide="trending-up" class="w-3 h-3 text-emerald-500"></i> ${m.winProbability.team1?.shortName} ${m.winProbability.team1?.probability}%
                    </span>
                    <span class="text-indigo-600 dark:text-indigo-400">
                        ${m.winProbability.team2?.shortName} ${m.winProbability.team2?.probability}%
                    </span>
                </div>
            ` : (cardSummaryText ? `
                <div class="mt-2 pt-1.5 border-t border-slate-100 dark:border-gray-800/80 text-[11px] text-slate-600 dark:text-gray-300 font-semibold truncate flex items-center gap-1.5">
                    <span class="w-1.5 h-1.5 rounded-full bg-[#059669] dark:bg-sky-400 shrink-0"></span>
                    <span>${cardSummaryText}</span>
                </div>
            ` : '')))}

            ${m.playerOfTheMatch ? `
                <div class="mt-1.5 pt-1 border-t border-amber-500/20 text-[10.5px] text-amber-700 dark:text-amber-400 font-bold truncate flex items-center gap-1.5">
                    <span class="shrink-0 text-xs">🏆</span>
                    <span class="truncate">POTM: <span class="text-slate-900 dark:text-white font-black">${escapeQuotes(m.playerOfTheMatch.name)}</span>${m.playerOfTheMatch.performance ? ` <span class="font-normal opacity-90 font-mono text-[9.5px]">(${escapeQuotes(m.playerOfTheMatch.performance)})</span>` : ''}</span>
                </div>
            ` : ''}

            ${m.playerOfTheSeries ? `
                <div class="mt-1 pt-1 border-t border-purple-500/20 text-[10.5px] text-purple-700 dark:text-purple-400 font-bold truncate flex items-center gap-1.5">
                    <span class="shrink-0 text-xs">🎖️</span>
                    <span class="truncate">${escapeQuotes(m.playerOfTheSeries.title || 'POTS')}: <span class="text-slate-900 dark:text-white font-black">${escapeQuotes(m.playerOfTheSeries.name)}</span>${m.playerOfTheSeries.teamName ? ` <span class="font-normal opacity-90 text-[9.5px]">(${escapeQuotes(m.playerOfTheSeries.teamName)})</span>` : ''}</span>
                </div>
            ` : ''}
        </div>
    `;
}

function renderMatchList() {
    const container = document.getElementById('match-list-container');
    if (!container) return;

    const prevScrollLeft = container.scrollLeft;

    let filtered = appState.matches;

    // Series Grouping Mode: When user tapped the Series Name on top of any match card
    if (appState.selectedSeriesFilter) {
        const sFilter = appState.selectedSeriesFilter.toLowerCase();
        filtered = filtered.filter(m => 
            (m.leagueName && m.leagueName.toLowerCase().includes(sFilter)) ||
            (m.description && m.description.toLowerCase().includes(sFilter))
        );
    } else if (appState.activeCategory === 'live') {
        filtered = appState.categories.live;
    } else if (appState.activeCategory === 'recent') {
        filtered = appState.categories.recent;
    } else if (appState.activeCategory === 'upcoming') {
        filtered = appState.categories.upcoming;
    }

    if (appState.searchQuery.trim() !== '') {
        const q = appState.searchQuery.toLowerCase();
        filtered = filtered.filter(m => 
            (m.name && m.name.toLowerCase().includes(q)) ||
            (m.leagueName && m.leagueName.toLowerCase().includes(q)) ||
            (m.location && m.location.toLowerCase().includes(q))
        );
    }

    if (appState.selectedSeriesFilter) {
        const sFilter = appState.selectedSeriesFilter.toLowerCase();
        
        // Retrieve full sequence of matches for this series (from API cache if available)
        let seriesAllMatches = [];
        if (appState.selectedSeriesLeagueId && appState.seriesMatchesCache && appState.seriesMatchesCache[appState.selectedSeriesLeagueId]) {
            seriesAllMatches = appState.seriesMatchesCache[appState.selectedSeriesLeagueId];
        } else {
            seriesAllMatches = (appState.matches || []).filter(m => 
                (m.leagueName && m.leagueName.toLowerCase().includes(sFilter)) ||
                (m.description && m.description.toLowerCase().includes(sFilter)) ||
                (m.name && m.name.toLowerCase().includes(sFilter))
            );
        }

        // Sort chronologically in A to Z sequence (earliest to latest)
        seriesAllMatches = [...seriesAllMatches].sort((a, b) => {
            const da = a.date ? new Date(a.date).getTime() : 0;
            const db = b.date ? new Date(b.date).getTime() : 0;
            return da - db;
        });

        const liveFeed = seriesAllMatches.filter(m => m.isLive);
        const recentFeed = seriesAllMatches.filter(m => !m.isLive && (m.isCompleted || (m.state && ['post', 'final', 'completed'].includes(m.state.toLowerCase()))));
        const upcomingFeed = seriesAllMatches.filter(m => !m.isLive && (m.isUpcoming || (m.state && ['pre', 'scheduled'].includes(m.state.toLowerCase()))));
        const totalMatchesCount = liveFeed.length + recentFeed.length + upcomingFeed.length;

        container.innerHTML = `
            <div class="w-full flex flex-col space-y-4">
                <div class="flex items-center justify-between bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-transparent border border-emerald-500/40 px-3.5 py-2.5 rounded-2xl shadow-xs">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <button onclick="clearSeriesFilter()" class="flex items-center gap-1.5 text-xs font-black text-emerald-800 dark:text-emerald-300 bg-white dark:bg-dark-800 hover:bg-emerald-50 dark:hover:bg-dark-700 border border-emerald-500/40 px-3 py-1.5 rounded-xl transition active:scale-95 cursor-pointer shadow-sm">
                            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i> All Matches
                        </button>
                        <span class="text-slate-400 font-bold">/</span>
                        <div class="flex items-center gap-1.5 truncate">
                            <div class="w-6 h-6 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center text-white shrink-0 shadow-2xs">
                                <i data-lucide="trophy" class="w-3.5 h-3.5"></i>
                            </div>
                            <span class="font-black text-xs sm:text-sm text-slate-900 dark:text-white truncate font-mono">${appState.selectedSeriesFilter}</span>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <button onclick="switchPlatformView('series')" class="flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-[#00ff88] bg-white dark:bg-dark-800 hover:bg-emerald-50 dark:hover:bg-dark-700 px-2.5 py-1 rounded-lg border border-emerald-500/40 transition shadow-2xs cursor-pointer">
                            <i data-lucide="award" class="w-3.5 h-3.5 text-amber-400"></i>
                            <span>Points Table</span>
                        </button>
                        <span class="text-[10px] font-mono font-black px-2.5 py-1 rounded-lg bg-emerald-600 text-white shadow-2xs shrink-0">
                            ${totalMatchesCount} ${totalMatchesCount === 1 ? 'Match' : 'Matches'}
                        </span>
                    </div>
                </div>

                ${liveFeed.length > 0 ? `
                    <div class="space-y-2">
                        <div class="flex items-center gap-1.5 text-xs font-mono font-black uppercase text-rose-500">
                            <span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
                            Live Now (${liveFeed.length})
                        </div>
                        <div class="flex flex-col lg:flex-row space-y-2.5 lg:space-y-0 lg:space-x-3 overflow-x-hidden lg:overflow-x-auto pb-1.5">
                            ${liveFeed.map(m => renderSingleMatchCard(m)).join('')}
                        </div>
                    </div>
                ` : ''}

                <div class="space-y-2">
                    <div class="flex items-center justify-between text-xs font-mono font-black uppercase text-emerald-700 dark:text-emerald-300">
                        <span class="flex items-center gap-1.5">
                            <i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-500"></i>
                            Completed Matches (Results)
                        </span>
                        <span class="text-[10px] font-mono text-slate-400">${recentFeed.length} Matches</span>
                    </div>
                    ${recentFeed.length > 0 ? `
                        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            ${recentFeed.map(m => renderSingleMatchCard(m)).join('')}
                        </div>
                    ` : '<div class="text-slate-400 text-xs py-3 text-center bg-slate-50 dark:bg-dark-900/50 rounded-xl border border-slate-200/60 dark:border-gray-800">No completed matches found for this series yet.</div>'}
                </div>

                <div class="space-y-2">
                    <div class="flex items-center justify-between text-xs font-mono font-black uppercase text-blue-600 dark:text-blue-400">
                        <span class="flex items-center gap-1.5">
                            <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-500"></i>
                            Upcoming Fixtures (Schedule)
                        </span>
                        <span class="text-[10px] font-mono text-slate-400">${upcomingFeed.length} Matches</span>
                    </div>
                    ${upcomingFeed.length > 0 ? `
                        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            ${upcomingFeed.map(m => renderSingleMatchCard(m)).join('')}
                        </div>
                    ` : '<div class="text-slate-400 text-xs py-3 text-center bg-slate-50 dark:bg-dark-900/50 rounded-xl border border-slate-200/60 dark:border-gray-800">No upcoming fixtures scheduled.</div>'}
                </div>
            </div>
        `;
        safeCreateIcons();
        startUpcomingCountdowns();
        return;
    }

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="text-center py-8 text-slate-400 text-xs w-full">
                <i data-lucide="inbox" class="w-6 h-6 mx-auto mb-2 opacity-50"></i>
                <p>No matches found in this category.</p>
            </div>
        `;
        safeCreateIcons();
        return;
    }

    container.innerHTML = filtered.map(m => renderSingleMatchCard(m)).join('');

    if (prevScrollLeft > 0) {
        container.scrollLeft = prevScrollLeft;
    }

    safeCreateIcons();
    startUpcomingCountdowns();
}

function isMobileLayoutActive() {
    return window.innerWidth < 1024 || document.body.classList.contains('layout-mode-mobile');
}

function selectMatch(leagueId, eventId, autoScroll = false) {
    appState.selectedLeagueId = leagueId;
    appState.selectedEventId = eventId;
    appState.activeInningsKey = null;

    // Persist selected match to localStorage
    try {
        localStorage.setItem('sports_dynasty_selected_match', JSON.stringify({ leagueId: leagueId, eventId: eventId }));
    } catch(e) {}

    renderMatchList();

    const isMobile = isMobileLayoutActive();
    const carouselSec = document.getElementById('section-match-carousel');
    const detailSec = document.getElementById('section-match-detail');
    const backBar = document.getElementById('mobile-match-back-bar');

    if (isMobile) {
        // Cricbuzz Mobile Focus View: Hide match list, show ONLY selected match
        if (carouselSec) carouselSec.classList.add('hidden');
        if (detailSec) detailSec.classList.remove('hidden');
        if (backBar) {
            backBar.classList.remove('hidden');
            backBar.classList.add('flex');
            
            // Set dynamic title
            const matchObj = (appState.matches || []).find(m => m.id === eventId);
            if (matchObj) {
                const titleEl = document.getElementById('mobile-back-match-title');
                const statusEl = document.getElementById('mobile-back-match-status');
                const c1 = matchObj.competitors?.[0]?.name || 'Team 1';
                const c2 = matchObj.competitors?.[1]?.name || 'Team 2';
                if (titleEl) titleEl.textContent = `${c1} vs ${c2}`;
                if (statusEl) statusEl.textContent = matchObj.statusText || matchObj.statusDetail || '⚡ Live Match Arena';
            }
        }
        
        safeCreateIcons();

        try {
            const cleanUrl = `/match/${leagueId}/${eventId}`;
            if (window.location.pathname !== cleanUrl) {
                history.pushState({ matchView: eventId, leagueId: leagueId }, '', cleanUrl);
            }
        } catch(e) {}
    } else {
        // Desktop View: Keep both carousel and details visible
        if (carouselSec) carouselSec.classList.remove('hidden');
        if (detailSec) detailSec.classList.remove('hidden');
        if (backBar) {
            backBar.classList.add('hidden');
            backBar.classList.remove('flex');
        }

        try {
            const cleanUrl = `/match/${leagueId}/${eventId}`;
            if (window.location.pathname !== cleanUrl) {
                history.replaceState({ matchView: eventId, leagueId: leagueId }, '', cleanUrl);
            }
        } catch(e) {}

        // Scroll ONLY the carousel container horizontally if user explicitly clicked next/prev
        if (autoScroll) {
            setTimeout(() => {
                const listContainer = document.getElementById('match-list-container');
                const activeCard = document.querySelector('.match-card.active-match');
                if (listContainer && activeCard) {
                    const cardLeft = activeCard.offsetLeft;
                    const cardWidth = activeCard.offsetWidth;
                    const containerWidth = listContainer.offsetWidth;
                    listContainer.scrollTo({
                        left: cardLeft - (containerWidth / 2) + (cardWidth / 2),
                        behavior: 'smooth'
                    });
                }
            }, 100);
        }
    }

    fetchMatchDetails(leagueId, eventId, true);
}

function backToMatchList() {
    try {
        localStorage.removeItem('sports_dynasty_selected_match');
    } catch(e) {}

    const carouselSec = document.getElementById('section-match-carousel');
    const detailSec = document.getElementById('section-match-detail');
    const backBar = document.getElementById('mobile-match-back-bar');

    if (carouselSec) carouselSec.classList.remove('hidden');
    if (backBar) {
        backBar.classList.add('hidden');
        backBar.classList.remove('flex');
    }

    if (isMobileLayoutActive()) {
        if (detailSec) detailSec.classList.add('hidden');
    } else {
        if (detailSec) detailSec.classList.remove('hidden');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    safeCreateIcons();

    try {
        if (window.location.pathname.startsWith('/match/')) {
            history.pushState(null, '', '/');
        } else if (window.location.hash.startsWith('#match-')) {
            history.pushState(null, '', window.location.pathname);
        }
    } catch(e) {}
}

window.addEventListener('popstate', (e) => {
    if (isMobileLayoutActive() && (!e.state || !e.state.matchView)) {
        backToMatchList();
    }
});

function scrollMatchList(offset) {
    const container = document.getElementById('match-list-container');
    if (container) {
        container.scrollBy({ left: offset, behavior: 'smooth' });
    }
}

function navigateMatch(direction) {
    if (!appState.matches || appState.matches.length === 0) return;
    const currIdx = appState.matches.findIndex(m => m.id === appState.selectedEventId);
    let nextIdx = currIdx + direction;
    if (nextIdx < 0) nextIdx = appState.matches.length - 1;
    if (nextIdx >= appState.matches.length) nextIdx = 0;

    const nextMatch = appState.matches[nextIdx];
    if (nextMatch) {
        selectMatch(nextMatch.leagueId, nextMatch.id, true);
    }
}
function renderAllMatchDetails(data) {
    if (!data) return;
    try { renderHeroBanner(data); } catch(e) { console.error("renderHeroBanner err:", e); }
    try { renderCricinfoLiveTab(data); } catch(e) { console.error("renderCricinfoLiveTab err:", e); }
    try { renderTvStreamTab(data); } catch(e) { console.error("renderTvStreamTab err:", e); }
    try { renderScorecardTab(data); } catch(e) { console.error("renderScorecardTab err:", e); }
    try { renderMatchCoverageTab(data); } catch(e) { console.error("renderMatchCoverageTab err:", e); }
    try { renderAnalyticsTab(data); } catch(e) { console.error("renderAnalyticsTab err:", e); }
    try { renderCommentaryTab(data); } catch(e) { console.error("renderCommentaryTab err:", e); }
    try { renderSquadsTab(data); } catch(e) { console.error("renderSquadsTab err:", e); }
    try { renderMatchInfoTab(data); } catch(e) { console.error("renderMatchInfoTab err:", e); }
    
    // Restore persistent active tab (e.g. scorecard, live, commentary) on page refresh
    try {
        const savedTab = localStorage.getItem('sports_dynasty_active_tab') || appState.activeTab || 'live';
        switchMainTab(savedTab);
    } catch(e) {}

    safeCreateIcons();
}

// Precision Cricket Calculation Helpers
function computeEconomy(overs, runs) {
    if (!overs || runs === undefined || runs === null) return "0.00";
    const ovStr = String(overs).trim();
    const rVal = parseFloat(runs);
    if (!ovStr || ovStr === "0" || ovStr === "0.0" || isNaN(rVal)) return "0.00";

    let totalOvers = 0;
    if (ovStr.includes('.')) {
        const parts = ovStr.split('.');
        const fullOv = parseFloat(parts[0]) || 0;
        const balls = parseFloat(parts[1]) || 0;
        totalOvers = fullOv + (balls / 6.0);
    } else {
        totalOvers = parseFloat(ovStr) || 0;
    }

    if (totalOvers <= 0) return "0.00";
    return (rVal / totalOvers).toFixed(2);
}

function computeStrikeRate(runs, balls) {
    const r = parseFloat(runs) || 0;
    const b = parseFloat(balls) || 0;
    if (b <= 0) return "0.00";
    return ((r / b) * 100.0).toFixed(2);
}

function computeCRRFromScore(scoreStr) {
    if (!scoreStr) return "";
    const s = String(scoreStr).trim();
    const rrMatch = s.match(/RR:\s*([\d\.]+)/i);
    if (rrMatch) return rrMatch[1].trim();
    const ovMatch = s.match(/(\d+\.?\d*)\s*(?:ovs?|overs?)/i);
    if (!ovMatch) return "";
    const ovStr = ovMatch[1];
    const sWithoutOvers = s.replace(ovMatch[0], "");
    const scoreMatch = sWithoutOvers.match(/(\d+)(?:\s*[\-/]\s*\d+)?/);
    if (!scoreMatch) return "";
    return computeEconomy(ovStr, scoreMatch[1]);
}

function cleanScoreString(str) {
    if (!str || str === '-' || str.toLowerCase() === 'yet to bat') return '-';
    let s = String(str).replace(/,\s*RR:\s*[\d\.]+/gi, '').trim();
    // If score string is purely overs without runs e.g. "(86 ov)", team has not batted yet!
    if (/^\s*\(?\s*\d+(?:\.\d+)?\s*(?:ov|overs)\s*\)?\s*$/i.test(s)) {
        return '-';
    }
    // Discard impossible 0/0 or 0 scores with opponent overs e.g. "0/0 (8.5 ov)" or "0 (8.5 ov)"
    if (/^\s*0(?:\s*\/\s*0)?\s*(?:\(\s*[\d\.]+\s*(?:ov|overs)?\s*\))?\s*$/i.test(s)) {
        const mOv = s.match(/\(\s*([\d\.]+)/);
        const ovVal = mOv ? parseFloat(mOv[1]) : 0;
        if (ovVal >= 0.2 || s.trim() === '0/0' || s.trim() === '0') {
            return '-';
        }
    }
    s = s.replace(/(\d+[\-/]\d+|\d+)\(/g, '$1 (');
    return s || '-';
}

function formatDismissalHTML(dismissal, isNotOut) {
    if (!dismissal || isNotOut || dismissal.toLowerCase() === 'not out' || dismissal.toLowerCase() === 'batting') {
        return `<span class="text-emerald-600 dark:text-emerald-400 font-bold text-xs">not out</span>`;
    }
    const d = String(dismissal).trim();
    if (!d) return `<span class="text-slate-400 text-xs">-</span>`;

    // Match 'c Fielder b Bowler'
    const cMatch = d.match(/^c\s+(.*?)\s+b\s+(.*)$/i);
    if (cMatch) {
        return `<span class="text-slate-500 dark:text-gray-400 text-xs">c <span class="font-semibold text-slate-800 dark:text-gray-200">${cMatch[1]}</span> b <span class="font-bold text-[#059669] dark:text-emerald-400">${cMatch[2]}</span></span>`;
    }

    // Match 'c & b Bowler'
    const cbMatch = d.match(/^c\s*&\s*b\s+(.*)$/i);
    if (cbMatch) {
        return `<span class="text-slate-500 dark:text-gray-400 text-xs">c & b <span class="font-bold text-[#059669] dark:text-emerald-400">${cbMatch[1]}</span></span>`;
    }

    // Match 'b Bowler'
    const bMatch = d.match(/^b\s+(.*)$/i);
    if (bMatch) {
        return `<span class="text-slate-500 dark:text-gray-400 text-xs">b <span class="font-bold text-[#059669] dark:text-emerald-400">${bMatch[1]}</span></span>`;
    }

    // Match 'lbw b Bowler'
    const lbwMatch = d.match(/^lbw\s+b\s+(.*)$/i);
    if (lbwMatch) {
        return `<span class="text-slate-500 dark:text-gray-400 text-xs"><span class="font-bold text-amber-700 dark:text-amber-400">lbw</span> b <span class="font-bold text-[#059669] dark:text-emerald-400">${lbwMatch[1]}</span></span>`;
    }

    // Match 'st Keeper b Bowler'
    const stMatch = d.match(/^st\s+(.*?)\s+b\s+(.*)$/i);
    if (stMatch) {
        return `<span class="text-slate-500 dark:text-gray-400 text-xs">st <span class="font-semibold text-slate-800 dark:text-gray-200">${stMatch[1]}</span> b <span class="font-bold text-[#059669] dark:text-emerald-400">${stMatch[2]}</span></span>`;
    }
    // Match 'run out (Fielder)'
    const roMatch = d.match(/run\s*out\s*(?:\((.*?)\))?/i);
    if (roMatch) {
        return `<span class="text-rose-600 dark:text-rose-400 font-bold text-xs">run out</span> ${roMatch[1] ? `<span class="text-slate-700 dark:text-gray-300 font-medium">(${roMatch[1]})</span>` : ''}`;
    }

    return `<span class="text-slate-700 dark:text-gray-300 font-medium text-xs">${d}</span>`;
}

function renderCompactWinProbBadge(winProb, c1, c2, isTestMatch) {
    if (!winProb) return '';
    const p1 = typeof winProb.team1?.probability === 'number' ? winProb.team1.probability : 50;
    const p2 = typeof winProb.team2?.probability === 'number' ? winProb.team2.probability : 50;
    const pDraw = typeof winProb.draw?.probability === 'number' ? winProb.draw.probability : 0;
    const name1 = winProb.team1?.shortName || c1?.abbr || 'Team 1';
    const name2 = winProb.team2?.shortName || c2?.abbr || 'Team 2';

    if (pDraw > 0) {
        return `
            <span class="bg-white/80 dark:bg-dark-900/90 px-2.5 py-1 rounded-lg border border-emerald-500/30 shadow-sm flex items-center gap-1.5 font-mono text-[11px]" title="${winProb.summary || 'Win Probability'}">
                <i data-lucide="trending-up" class="w-3.5 h-3.5 text-emerald-500 shrink-0"></i>
                <span class="font-black text-emerald-600 dark:text-emerald-400">${name1} ${p1}%</span>
                <span class="opacity-30">|</span>
                <span class="text-slate-500 dark:text-gray-400 font-medium">Draw ${pDraw}%</span>
                <span class="opacity-30">|</span>
                <span class="font-black text-indigo-600 dark:text-indigo-400">${name2} ${p2}%</span>
            </span>
        `;
    }

    return `
        <span class="bg-white/80 dark:bg-dark-900/90 px-2.5 py-1 rounded-lg border border-emerald-500/30 shadow-sm flex items-center gap-1.5 font-mono text-[11px]" title="${winProb.summary || 'Win Probability'}">
            <i data-lucide="trending-up" class="w-3.5 h-3.5 text-emerald-500 shrink-0"></i>
            <span class="font-black text-emerald-600 dark:text-emerald-400">${name1} ${p1}%</span>
            <span class="opacity-30">•</span>
            <span class="font-black text-indigo-600 dark:text-indigo-400">${name2} ${p2}%</span>
        </span>
    `;
}

function resolveTeamScoreFromInnings(competitor, innings) {
    if (!competitor || !innings) return '';
    const compName = competitor.name || '';
    const compAbbr = competitor.abbr || '';
    const parts = [];
    const intKeys = Object.keys(innings).filter(k => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b);
    for (const k of intKeys) {
        const inn = innings[String(k)];
        if (!inn) continue;
        const innTeam = inn.teamName || inn.team || '';
        if (matchTeamNameOrAbbr(compName, compAbbr, innTeam)) {
            const tot = String(inn.total || inn.runs || '').trim();
            const cleanTot = cleanScoreString(tot);
            if (cleanTot && cleanTot !== '-') {
                parts.push(cleanTot);
            }
        }
    }
    return parts.join(' & ');
}

function renderHeroBanner(data) {
    const container = document.getElementById('match-hero-content');
    if (!container) return;
    if (!data) return;

    try {
        let competitors = data.competitors;
        if (!competitors || competitors.length === 0) {
            const matchObj = (appState.matches || []).find(m => String(m.id) === String(data.matchId || data.id || appState.selectedEventId));
            if (matchObj && matchObj.competitors && matchObj.competitors.length > 0) {
                competitors = matchObj.competitors;
            }
        }

        const c1 = (competitors && competitors[0]) ? competitors[0] : { name: 'Team 1', score: '' };
        const c2 = (competitors && competitors[1]) ? competitors[1] : { name: 'Team 2', score: '' };

        const c1Name = String(c1.name || 'Team 1');
        const c2Name = String(c2.name || 'Team 2');
        const c1Abbr = String(c1.abbr || 'TM1');
        const c2Abbr = String(c2.abbr || 'TM2');
        let c1Score = cleanScoreString(c1.score || '');
        if (c1Score === '-') c1Score = '';
        let c2Score = cleanScoreString(c2.score || '');
        if (c2Score === '-') c2Score = '';

        // Fallback: If score is missing or "-", resolve directly from scorecard innings
        if (!c1Score && data.innings) {
            c1Score = resolveTeamScoreFromInnings(c1, data.innings) || c1Score;
            c1Score = cleanScoreString(c1Score);
            if (c1Score === '-') c1Score = '';
        }
        if (!c2Score && data.innings) {
            c2Score = resolveTeamScoreFromInnings(c2, data.innings) || c2Score;
            c2Score = cleanScoreString(c2Score);
            if (c2Score === '-') c2Score = '';
        }

        // Hide Points Table tab for bilateral series (multi-team tournaments only)
        const standingsTabBtn = document.querySelector('.cricinfo-tab[data-tab="standings"], .main-tab-btn[data-tab="standings"]');
        if (standingsTabBtn) {
            if (isBilateralSeries(data)) {
                standingsTabBtn.classList.add('hidden');
                if (appState.activeTab === 'standings') {
                    switchMainTab('live');
                }
            } else {
                standingsTabBtn.classList.remove('hidden');
            }
        }

        let matchDate = data.date;
        if (!matchDate) {
            const matchObj = (appState.matches || []).find(m => String(m.id) === String(data.matchId || data.id || appState.selectedEventId));
            if (matchObj && matchObj.date) {
                matchDate = matchObj.date;
            }
        }
        data.date = matchDate;

        const statusDetail = String(data.statusDetail || 'LIVE');
        const isLive = data.state ? (data.state.toLowerCase() === 'in' || data.state.toLowerCase() === 'live') : false;
        const isCompleted = data.state ? (data.state.toLowerCase() === 'post' || data.state.toLowerCase() === 'final' || data.state.toLowerCase() === 'completed') : false;

        const c1IsBatting = isTeamCurrentlyBatting(c1, data);
        const c2IsBatting = !c1IsBatting ? isTeamCurrentlyBatting(c2, data) : false;

        // Active innings protection:
        // In 1st Innings of a live match, the fielding team has Yet to Bat and MUST NEVER show overs
        if (isLive) {
            const isFirstInningsActive = Boolean(
                (data.currentInnings && String(data.currentInnings.inningsNumber) === '1') ||
                (data.innings && Object.keys(data.innings).length <= 1 && c1IsBatting) ||
                (statusDetail && /1st\s*inn/i.test(statusDetail) && c1IsBatting)
            );
            if (isFirstInningsActive) {
                if (c1IsBatting && !c2IsBatting) {
                    c2Score = '';
                } else if (c2IsBatting && !c1IsBatting) {
                    c1Score = '';
                }
            }
        }
        const isUpcoming = Boolean(
            !isLive && !isCompleted && 
            (data.state === 'pre' || 
             (statusDetail.toLowerCase().includes('scheduled') || statusDetail.toLowerCase().includes('starts')) ||
             (data.date && new Date(data.date).getTime() > Date.now()))
        );
        const isStumps = statusDetail.toLowerCase().includes('stumps') || statusDetail.toLowerCase().includes('tea') || statusDetail.toLowerCase().includes('lunch');

        let statusPill = '';
        if (isStumps) {
            statusPill = `<span class="text-[11px] font-black uppercase px-3 py-1 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/50 shadow-[0_0_12px_rgba(245,158,11,0.4)] flex items-center gap-1.5"><i data-lucide="moon" class="w-3.5 h-3.5"></i> ${statusDetail}</span>`;
        } else if (isLive) {
            statusPill = `<span class="pulse-live-badge text-[11px] font-black uppercase px-3 py-1 rounded-full flex items-center gap-1.5 shadow-[0_0_15px_rgba(239,68,68,0.7)] animate-broadcast-pulse"><span class="w-2 h-2 rounded-full bg-white animate-ping"></span> 3D LIVE ON AIR</span>`;
        } else if (isUpcoming) {
            const istTimeStr = formatMatchTimeIST(data.date);
            statusPill = `<span class="text-[11px] font-black uppercase px-3 py-1 rounded-full bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/40 shadow-sm flex items-center gap-1.5 font-mono"><i data-lucide="clock" class="w-3.5 h-3.5 text-blue-500"></i> ${istTimeStr}</span>`;
        } else {
            statusPill = `<span class="text-[11px] font-black uppercase px-3 py-1 rounded-full bg-slate-200 dark:bg-dark-800 text-slate-800 dark:text-emerald-300 border border-slate-300 dark:border-emerald-500/40 shadow-sm">${statusDetail}</span>`;
        }

        let situationBanner = String(data.leadSummary || data.statusDetail || 'In Progress');

        // Sync sticky mobile back bar details
        const backTitle = document.getElementById('mobile-back-match-title');
        const backStatus = document.getElementById('mobile-back-match-status');
        if (backTitle) backTitle.textContent = `${c1Name} vs ${c2Name}`;
        if (backStatus) {
            if (isUpcoming) {
                backStatus.textContent = `Starts: ${formatMatchTimeIST(data.date)}`;
            } else {
                backStatus.textContent = situationBanner || statusDetail || '⚡ Live Match';
            }
        }

        const c1Winner = String(c1.isWinner) === 'true';
        const c2Winner = String(c2.isWinner) === 'true';

        if (isUpcoming) {
            const istTimeStr = formatMatchTimeIST(data.date);
            const cd = computeAnticlockwiseCountdown(data.date);
            situationBanner = `
                <div class="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                    <span class="text-xs sm:text-sm font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                        <i data-lucide="calendar" class="w-4 h-4 text-emerald-500"></i>
                        Match Time: <span class="text-emerald-600 dark:text-[#00ff88] font-mono font-black">${istTimeStr}</span>
                    </span>
                    <div class="upcoming-hero-countdown flex items-center gap-2 px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-mono font-black text-xs shadow-sm" data-match-date="${data.date || ''}">
                        <svg class="w-4 h-4 text-amber-500 animate-spin-reverse shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                            <circle cx="12" cy="12" r="10" stroke-dasharray="60" stroke-dashoffset="15"></circle>
                            <polyline points="12 6 12 12 8 14"></polyline>
                        </svg>
                        <span class="countdown-hero-text">${cd.isLiveNow ? 'Match Starting Soon' : `Starts in: ${cd.text}`}</span>
                    </div>
                </div>
            `;
        } else if (isCompleted || statusDetail.toLowerCase().includes('won by') || statusDetail.toLowerCase().includes('drawn') || statusDetail.toLowerCase().includes('tied') || statusDetail.toLowerCase().includes('abandoned') || statusDetail.toLowerCase().includes('no result') || situationBanner.toLowerCase().includes('won by') || situationBanner.toLowerCase().includes('drawn')) {
            if (data.leadSummary && !data.leadSummary.toLowerCase().includes('lead by') && !data.leadSummary.toLowerCase().includes('trail by')) {
                situationBanner = data.leadSummary;
            } else if (statusDetail.toLowerCase().includes('won by') || statusDetail.toLowerCase().includes('drawn') || statusDetail.toLowerCase().includes('tied') || statusDetail.toLowerCase().includes('abandoned') || statusDetail.toLowerCase().includes('no result')) {
                situationBanner = statusDetail;
            } else if (c1Winner) {
                situationBanner = `${c1Name} won`;
            } else if (c2Winner) {
                situationBanner = `${c2Name} won`;
            } else {
                situationBanner = statusDetail || 'Match Completed';
            }
        }

        const seriesText = data.description ? `${data.description}, ${data.location || ''}` : String(data.location || '');

        // Determine accurate CRR
        let currentCRR = String(data.crr || (data.liveCrease ? data.liveCrease.crr : "") || "");
        if (!currentCRR) {
            currentCRR = computeCRRFromScore(c2Score) || computeCRRFromScore(c1Score);
        }
        const last10 = String(data.liveCrease && data.liveCrease.last10Overs ? data.liveCrease.last10Overs : "");

        // Compute Required Run Rate (RRR) and Chase Equation for 2nd innings chase in limited overs
        const chaseDetailInfo = extractOrComputeChaseEquation(data, c1Score, c2Score, c1, c2);
        let liveRRR = (chaseDetailInfo && chaseDetailInfo.rrr !== '-') ? chaseDetailInfo.rrr : "";

        // Determine active batting team for dynamic 3D Active Pod highlighting

        const displayBadge = data.currentInnings && data.currentInnings.displayBadge ? String(data.currentInnings.displayBadge) : '';

        const shareTitle = `${c1Name} vs ${c2Name}`;
        const shareScore = `${c1Name} ${c1Score} | ${c2Name} ${c2Score}`;

        container.innerHTML = `
            <div class="flex flex-col space-y-3">
                <!-- 3D Top Subtitle & Prev/Next Bar -->
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 pb-2 text-xs text-slate-500 dark:text-gray-400">
                    <div class="flex items-center gap-2.5">
                        ${statusPill}
                        <span class="font-bold truncate max-w-xl text-slate-700 dark:text-emerald-200 text-xs">${seriesText}</span>
                    </div>
                    <div class="flex items-center gap-2 text-slate-600 dark:text-gray-300 font-black text-xs">
                        <button onclick="shareActiveMatchWhatsApp('${escapeQuotes(shareTitle)}', '${escapeQuotes(shareScore)}', '${escapeQuotes(situationBanner)}')" 
                                class="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25D366]/15 hover:bg-[#25D366]/30 text-[#16a34a] dark:text-[#4ade80] border border-[#25D366]/40 transition active:scale-95 cursor-pointer text-[11px] font-bold shadow-2xs" 
                                title="Share live match to WhatsApp">
                            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                            <span>Share</span>
                        </button>
                        <button onclick="navigateMatch(-1)" class="hover:text-emerald-500 dark:hover:text-emerald-400 flex items-center gap-1 transition px-2.5 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-dark-800 border border-transparent hover:border-emerald-500/30 active:scale-95">
                            <i data-lucide="chevron-left" class="w-3.5 h-3.5"></i> Prev
                        </button>
                        <span class="opacity-40">|</span>
                        <button onclick="navigateMatch(1)" class="hover:text-emerald-500 dark:hover:text-emerald-400 flex items-center gap-1 transition px-2.5 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-dark-800 border border-transparent hover:border-emerald-500/30 active:scale-95">
                            Next <i data-lucide="chevron-right" class="w-3.5 h-3.5"></i>
                        </button>
                    </div>
                </div>

                <!-- 3D Teams Scoreboard Arena (Compact Neon Cards) -->
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2 py-0.5">
                    <!-- Team 1 3D HUD Box -->
                    <div class="hud-glass-panel p-2 sm:p-2.5 rounded-xl flex items-center justify-between gap-2 ${c1IsBatting ? 'border-2 border-[#00ff88] shadow-[0_0_22px_rgba(0,255,136,0.35)] bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent' : 'border border-emerald-500/30'} shadow-xs hover:border-[#00ff88]/60 transition">
                        <div class="flex items-center space-x-2.5 truncate">
                            ${renderTeamLogo(c1Name, c1.logo, 'w-8 h-8 sm:w-10 sm:h-10')}
                            <div class="truncate">
                                <span class="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate tracking-tight block ${c1Winner ? 'text-emerald-600 dark:text-[#00ff88] drop-shadow-[0_0_8px_rgba(0,255,136,0.5)]' : ''}">${c1Name}</span>
                                <span class="text-[9px] font-bold text-slate-400 dark:text-emerald-400/80 uppercase tracking-widest">${c1Abbr}</span>
                            </div>
                        </div>
                        ${renderMultiInningsScoreHTML(c1Score, c1IsBatting, isLive, currentCRR, false)}
                    </div>

                    <!-- Team 2 3D HUD Box -->
                    <div class="hud-glass-panel p-2 sm:p-2.5 rounded-xl flex items-center justify-between gap-2 ${c2IsBatting ? 'border-2 border-[#00ff88] shadow-[0_0_22px_rgba(0,255,136,0.35)] bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent' : 'border border-emerald-500/30'} shadow-xs hover:border-[#00ff88]/60 transition">
                        <div class="flex items-center space-x-2.5 truncate">
                            ${renderTeamLogo(c2Name, c2.logo, 'w-8 h-8 sm:w-10 sm:h-10')}
                            <div class="truncate">
                                <span class="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate tracking-tight block ${c2Winner ? 'text-emerald-600 dark:text-[#00ff88] drop-shadow-[0_0_8px_rgba(0,255,136,0.5)]' : ''}">${c2Name}</span>
                                <span class="text-[9px] font-bold text-slate-400 dark:text-emerald-400/80 uppercase tracking-widest">${c2Abbr}</span>
                            </div>
                        </div>
                        ${renderMultiInningsScoreHTML(c2Score, c2IsBatting, isLive, currentCRR, true)}
                    </div>
                </div>

                <!-- Match Situation & 3D Telemetry Lower Third -->
                <div class="pt-2.5 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2.5">
                    <div class="flex flex-wrap items-center gap-2 sm:gap-3">
                        <div class="text-sm sm:text-base font-black text-[#059669] dark:text-emerald-400 flex items-center gap-2 drop-shadow-xs">
                            <i data-lucide="zap" class="w-4 h-4 text-amber-400 animate-pulse"></i>
                            <span>${situationBanner}</span>
                            ${displayBadge ? `
                                <span class="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md uppercase tracking-wide border border-emerald-400/40">
                                    ${displayBadge}
                                </span>
                            ` : ''}
                        </div>

                        ${data.playerOfTheMatch ? `
                            <!-- Man of the Match Chip directly next to Match Result -->
                            <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-transparent dark:from-amber-950/60 dark:to-dark-900 border border-amber-500/40 shadow-xs">
                                <div class="relative shrink-0 flex items-center">
                                    <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden border border-amber-400 bg-white dark:bg-dark-800 flex items-center justify-center shadow-xs">
                                        <img src="${data.playerOfTheMatch.headshot || 'https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png'}" 
                                             alt="${escapeQuotes(data.playerOfTheMatch.name)}" 
                                             class="w-full h-full object-cover object-top" 
                                             onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';">
                                    </div>
                                    <span class="absolute -bottom-1 -right-1 text-[9px] leading-none">🏆</span>
                                </div>
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="text-[10.5px] font-mono font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-0.5">
                                        <i data-lucide="award" class="w-3.5 h-3.5 text-amber-500"></i>
                                        <span>POTM:</span>
                                    </span>
                                    <span class="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                                        ${escapeQuotes(data.playerOfTheMatch.name)}
                                    </span>
                                    ${data.playerOfTheMatch.teamName ? `
                                        <span class="text-[10.5px] text-slate-500 dark:text-gray-400 font-bold">(${escapeQuotes(data.playerOfTheMatch.teamName)})</span>
                                    ` : ''}
                                    ${data.playerOfTheMatch.performance ? `
                                        <span class="text-[10px] sm:text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                            ${escapeQuotes(data.playerOfTheMatch.performance)}
                                        </span>
                                    ` : ''}
                                </div>
                            </div>
                        ` : ''}

                        ${data.playerOfTheSeries ? `
                            <!-- Player of the Series/Tournament Chip -->
                            <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl bg-gradient-to-r from-purple-500/20 via-purple-500/10 to-transparent dark:from-purple-950/60 dark:to-dark-900 border border-purple-500/40 shadow-xs">
                                <div class="relative shrink-0 flex items-center">
                                    <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden border border-purple-400 bg-white dark:bg-dark-800 flex items-center justify-center shadow-xs">
                                        <img src="${data.playerOfTheSeries.headshot || 'https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png'}" 
                                             alt="${escapeQuotes(data.playerOfTheSeries.name)}" 
                                             class="w-full h-full object-cover object-top" 
                                             onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';">
                                    </div>
                                    <span class="absolute -bottom-1 -right-1 text-[9px] leading-none">🎖️</span>
                                </div>
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="text-[10.5px] font-mono font-black uppercase tracking-wider text-purple-700 dark:text-purple-400 flex items-center gap-0.5">
                                        <i data-lucide="award" class="w-3.5 h-3.5 text-purple-500"></i>
                                        <span>${escapeQuotes(data.playerOfTheSeries.title || 'Player of the Series')}:</span>
                                    </span>
                                    <span class="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                                        ${escapeQuotes(data.playerOfTheSeries.name)}
                                    </span>
                                    ${data.playerOfTheSeries.teamName ? `
                                        <span class="text-[10.5px] text-slate-500 dark:text-gray-400 font-bold">(${escapeQuotes(data.playerOfTheSeries.teamName)})</span>
                                    ` : ''}
                                    ${data.playerOfTheSeries.performance ? `
                                        <span class="text-[10px] sm:text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-purple-500/20 text-purple-800 dark:text-purple-300 border border-purple-500/30">
                                            ${escapeQuotes(data.playerOfTheSeries.performance)}
                                        </span>
                                    ` : ''}
                                </div>
                            </div>
                        ` : ''}
                    </div>

                    <div class="text-[11px] sm:text-xs text-slate-600 dark:text-gray-300 font-bold flex flex-wrap items-center gap-2">
                        ${liveRRR ? `
                            <span class="bg-gradient-to-r from-rose-500/15 via-rose-500/10 to-transparent dark:from-rose-950/60 dark:to-dark-900 px-3 py-1 rounded-lg border border-rose-500/40 shadow-sm text-rose-700 dark:text-[#ff4d6d] font-mono font-black flex items-center gap-1.5" title="Required Run Rate: ${liveRRR}">
                                <i data-lucide="target" class="w-3.5 h-3.5 text-rose-500 animate-pulse"></i>
                                <span>RRR: <span class="text-slate-900 dark:text-white font-black">${liveRRR}</span></span>
                            </span>
                        ` : renderCompactWinProbBadge(data.winProbability, c1, c2, data.isTestMatch)}
                        ${currentCRR ? `<span class="bg-white/80 dark:bg-dark-900/90 px-3 py-1 rounded-lg border border-emerald-500/30 shadow-sm">CRR: <span class="font-mono font-black text-emerald-600 dark:text-emerald-400">${currentCRR}</span></span>` : ''}
                        ${last10 ? `<span class="bg-white/80 dark:bg-dark-900/90 px-3 py-1 rounded-lg border border-emerald-500/30 shadow-sm">Last 10: <span class="font-mono font-bold text-slate-800 dark:text-gray-200">${last10}</span></span>` : ''}
                    </div>
                </div>
            </div>
        `;
        safeCreateIcons();
        startUpcomingCountdowns();
    } catch(err) {
        console.error("renderHeroBanner execution error:", err);
    }
}

window.shareActiveMatchWhatsApp = function(title, scoreText, sitText) {
    const matchUrl = appState.selectedLeagueId && appState.selectedEventId 
        ? `https://sportsdynasty.in/match/${appState.selectedLeagueId}/${appState.selectedEventId}` 
        : 'https://sportsdynasty.in';
    const text = `🏏 *${title}* Live Scorecard\n📊 ${scoreText}\n⚡ ${sitText}\n👉 Watch Live Ball-by-Ball Scorecard on Sports Dynasty:\n${matchUrl}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
};

window.shareActiveMatchTelegram = function(title, scoreText, sitText) {
    const matchUrl = appState.selectedLeagueId && appState.selectedEventId 
        ? `https://sportsdynasty.in/match/${appState.selectedLeagueId}/${appState.selectedEventId}` 
        : 'https://sportsdynasty.in';
    const text = `🏏 ${title} | ${scoreText} • ${sitText} - Live on Sports Dynasty\n👉 ${matchUrl}`;
    window.open(`https://t.me/share/url?url=${encodeURIComponent(matchUrl)}&text=${encodeURIComponent(text)}`, '_blank');
};

// -------------------------------------------------------------
// LIVE TAB - CRICINFO MATCH CENTER TABLE & MATCH PULSE
// -------------------------------------------------------------

function computeLast5Overs(recentDeliveries, last10Str, crrStr, fowList = [], totalStr = '') {
    // 1. Compute from parsed recentDeliveries if available
    if (recentDeliveries && Array.isArray(recentDeliveries) && recentDeliveries.length > 0) {
        const overs = [];
        let currentOv = [];
        for (const d of recentDeliveries) {
            if (d === '|') {
                if (currentOv.length > 0) {
                    overs.push(currentOv);
                    currentOv = [];
                }
            } else {
                currentOv.push(d);
            }
        }
        if (currentOv.length > 0) overs.push(currentOv);

        const last5 = overs.slice(-5);
        if (last5.length > 0) {
            let totalRuns = 0;
            let totalWkts = 0;
            let totalBalls = 0;
            for (const ov of last5) {
                for (const b of ov) {
                    const bStr = String(b).trim().toUpperCase();
                    if (bStr === 'W' || bStr.includes('W')) {
                        totalWkts++;
                        totalBalls++;
                    } else if (bStr === '0' || bStr === '•' || bStr === '.') {
                        totalBalls++;
                    } else if (/^\d+$/.test(bStr)) {
                        totalRuns += parseInt(bStr, 10);
                        totalBalls++;
                    } else {
                        const m = bStr.match(/(\d+)/);
                        if (m) totalRuns += parseInt(m[1], 10);
                        totalBalls++;
                    }
                }
            }
            if (totalBalls > 0) {
                const rr = (totalBalls >= 6) ? (totalRuns / (totalBalls / 6.0)).toFixed(2) : totalRuns.toFixed(2);
                const wTxt = `${totalWkts} wkt${totalWkts !== 1 ? 's' : ''}`;
                return `${totalRuns} runs, ${wTxt} (RR: ${rr})`;
            }
        }
    }

    // 2. Compute exact wickets from Fall of Wickets (FOW) if available
    let wktsInLast5 = 0;
    let hasWktCalc = false;
    if (fowList && Array.isArray(fowList) && fowList.length > 0 && totalStr) {
        const ovMatch = totalStr.match(/(\d+(?:\.\d+)?)\s*(?:ov|overs)/i);
        if (ovMatch) {
            const ovs = parseFloat(ovMatch[1]);
            const fullOvs = Math.floor(ovs);
            const extraBalls = Math.round((ovs - fullOvs) * 10);
            const currBalls = fullOvs * 6 + extraBalls;
            const cutoffBalls = Math.max(0, currBalls - 30);

            for (const w of fowList) {
                if (w && w.overs) {
                    const wOv = parseFloat(w.overs);
                    const wFull = Math.floor(wOv);
                    const wExtra = Math.round((wOv - wFull) * 10);
                    const wBalls = wFull * 6 + wExtra;
                    if (wBalls >= cutoffBalls) {
                        wktsInLast5++;
                    }
                }
            }
            hasWktCalc = true;
        }
    }

    // 3. Check if last10Str has text
    if (last10Str) {
        if (!last10Str.toLowerCase().includes('wkt') && hasWktCalc) {
            return `${last10Str}, ${wktsInLast5} wkt${wktsInLast5 !== 1 ? 's' : ''}`;
        }
        return last10Str;
    }

    // 4. Fallback from CRR with exact wickets count
    if (crrStr) {
        const c = parseFloat(crrStr);
        if (!isNaN(c) && c > 0) {
            const r = Math.round(c * 5);
            const wTxt = hasWktCalc ? `${wktsInLast5} wkt${wktsInLast5 !== 1 ? 's' : ''}` : '0 wkts';
            return `${r} runs, ${wTxt} (RR: ${crrStr})`;
        }
    }

    return '-';
}

function computeTestSessionJS(notes, totalStr, crrStr) {
    if (!totalStr) return '';
    let s = String(totalStr);
    if (s.includes('&')) {
        const parts = s.split('&');
        s = parts[parts.length - 1].trim();
    }
    let curRuns = 0;
    let curWkts = 0;
    let curBalls = 0;

    const rMatch = s.match(/(\d+)(?:[/-](\d+))?/);
    if (rMatch) {
        curRuns = parseInt(rMatch[1], 10);
        curWkts = rMatch[2] ? parseInt(rMatch[2], 10) : 0;
        if (s.toLowerCase().includes('all out') || s.includes('/10') || s.includes('-10')) {
            curWkts = 10;
        }
    }
    const ovMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:ov|overs)/i);
    if (ovMatch) {
        const ovs = parseFloat(ovMatch[1]);
        const full = Math.floor(ovs);
        curBalls = full * 6 + Math.round((ovs - full) * 10);
    }

    if (curBalls <= 0 && curRuns <= 0) return '';

    const allInningsCheckpoints = [];
    let currentInnCps = [{ type: 'start', runs: 0, wkts: 0, balls: 0 }];
    let lastBallsSeen = 0;

    if (notes && Array.isArray(notes)) {
        for (const n of notes) {
            const text = String(n).trim();

            if (text.toLowerCase().includes('innings break')) {
                const mIb = text.match(/innings\s*break:\s*.*?(?:-\s*)?(\d+)(?:[/-](\d+))?\s*(?:in\s*)?(\d+(?:\.\d+)?)\s*overs?/i);
                if (mIb) {
                    const ibOvs = parseFloat(mIb[3]);
                    const ibFull = Math.floor(ibOvs);
                    currentInnCps.push({
                        type: 'innings break',
                        runs: parseInt(mIb[1], 10),
                        wkts: mIb[2] ? parseInt(mIb[2], 10) : 10,
                        balls: ibFull * 6 + Math.round((ibOvs - ibFull) * 10)
                    });
                }
                allInningsCheckpoints.push(currentInnCps);
                currentInnCps = [{ type: 'start', runs: 0, wkts: 0, balls: 0 }];
                lastBallsSeen = 0;
                continue;
            }

            const cpMatch = text.match(/(lunch|tea|end\s*of\s*day|stumps):\s*.*?(?:-\s*)?(\d+)(?:[/-](\d+))?\s*(?:in\s*)?(\d+(?:\.\d+)?)\s*overs?/i);
            if (cpMatch) {
                const cOvs = parseFloat(cpMatch[4]);
                const cFull = Math.floor(cOvs);
                const cBalls = cFull * 6 + Math.round((cOvs - cFull) * 10);

                if (cBalls < lastBallsSeen && lastBallsSeen > 120) {
                    allInningsCheckpoints.push(currentInnCps);
                    currentInnCps = [{ type: 'start', runs: 0, wkts: 0, balls: 0 }];
                }

                currentInnCps.push({
                    type: cpMatch[1].toLowerCase(),
                    runs: parseInt(cpMatch[2], 10),
                    wkts: cpMatch[3] ? parseInt(cpMatch[3], 10) : 0,
                    balls: cBalls
                });
                lastBallsSeen = cBalls;
            }
        }
    }

    allInningsCheckpoints.push(currentInnCps);

    const cps = allInningsCheckpoints[allInningsCheckpoints.length - 1];
    let validCps = cps.filter(cp => cp.balls <= curBalls && cp.runs <= curRuns);
    if (!validCps || validCps.length === 0) {
        validCps = [{ type: 'start', runs: 0, wkts: 0, balls: 0 }];
    }

    const lastCp = validCps[validCps.length - 1];
    let startCp, endRuns, endWkts, endBalls;

    if (curBalls > lastCp.balls) {
        startCp = lastCp;
        endRuns = curRuns;
        endWkts = curWkts;
        endBalls = curBalls;
    } else {
        if (validCps.length >= 2) {
            startCp = validCps[validCps.length - 2];
            endRuns = lastCp.runs;
            endWkts = lastCp.wkts;
            endBalls = lastCp.balls;
        } else {
            startCp = validCps[0];
            endRuns = lastCp.runs;
            endWkts = lastCp.wkts;
            endBalls = lastCp.balls;
        }
    }

    const sRuns = Math.max(0, endRuns - startCp.runs);
    const sWkts = Math.max(0, endWkts - startCp.wkts);
    const sBalls = Math.max(0, endBalls - startCp.balls);

    if (sBalls <= 0) return '';

    const sOvs = (sBalls % 6 !== 0) ? `${Math.floor(sBalls / 6)}.${sBalls % 6}` : `${Math.floor(sBalls / 6)}.0`;
    const sRR = (sRuns / (sBalls / 6.0)).toFixed(2);
    const wTxt = `${sWkts} wkt${sWkts !== 1 ? 's' : ''}`;

    return `${sRuns} runs, ${wTxt} (${sOvs} ov, RR: ${sRR})`;
}

function formatScorecardTotalWithRR(totalStr, runsFallback) {
    if (!totalStr && !runsFallback) return '-';
    let cleanTot = cleanScoreString(totalStr || runsFallback || '0');
    if (cleanTot.toLowerCase().includes('rr:')) return cleanTot;

    // Extract runs
    const rMatch = cleanTot.match(/(\d+)(?:[/-]\d+)?/);
    let runs = rMatch ? parseInt(rMatch[1], 10) : 0;
    if (!runs && runsFallback) {
        const rMatch2 = String(runsFallback).match(/(\d+)/);
        if (rMatch2) runs = parseInt(rMatch2[1], 10);
    }

    // Extract overs
    const ovMatch = cleanTot.match(/(\d+(?:\.\d+)?)\s*(?:ov|overs)/i);
    if (ovMatch) {
        const ovs = parseFloat(ovMatch[1]);
        const fullOvs = Math.floor(ovs);
        const extraBalls = Math.round((ovs - fullOvs) * 10);
        const balls = fullOvs * 6 + extraBalls;
        if (balls > 0 && runs >= 0) {
            const rr = (runs / (balls / 6.0)).toFixed(2);
            if (cleanTot.includes('(') && cleanTot.includes(')')) {
                cleanTot = cleanTot.replace(/\)/, `, RR: ${rr})`);
            } else {
                cleanTot += ` (RR: ${rr})`;
            }
        }
    }

    return cleanTot;
}

function getPlayerInitials(name) {
    if (!name) return 'CR';
    const clean = name.replace(/\s*\([^\)]*\)/g, '').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderPlayerAvatar(name, headshotUrl, customClass = 'w-6 h-6 sm:w-7 sm:h-7') {
    const initials = getPlayerInitials(name);
    const cleanHeadshot = (headshotUrl && !headshotUrl.includes('default-player-logo')) ? headshotUrl : '';

    if (cleanHeadshot) {
        return `
            <div class="relative ${customClass} rounded-full overflow-hidden shrink-0 border border-emerald-500/40 bg-slate-100 dark:bg-dark-800 shadow-2xs inline-flex items-center justify-center">
                <img src="${cleanHeadshot}" 
                     alt="${name}" 
                     class="w-full h-full object-cover" 
                     onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />
                <div style="display:none;" class="w-full h-full bg-gradient-to-br from-emerald-600 to-teal-800 text-white font-black text-[9px] sm:text-[10px] items-center justify-center select-none">
                    ${initials}
                </div>
            </div>
        `;
    }

    return `
        <div class="${customClass} rounded-full bg-gradient-to-br from-emerald-600 to-teal-800 text-white font-black text-[9px] sm:text-[10px] flex items-center justify-center border border-emerald-400/40 shadow-2xs shrink-0 select-none">
            ${initials}
        </div>
    `;
}

// Dynamic Real-Time Strike Tracker
if (!window.liveStrikeTracker) window.liveStrikeTracker = {};

function resolveActiveStriker(matchKey, batters, data) {
    if (!batters || batters.length === 0) return 0;
    if (batters.length === 1) return 0;

    const isMatchCompleted = (data.state && (data.state.toLowerCase() === 'post' || data.state.toLowerCase() === 'final'));
    if (isMatchCompleted) return -1;

    // 1. Check if user clicked a batter to toggle strike
    if (!window.liveStrikeTracker[matchKey]) {
        const initialStrikerIdx = batters.findIndex(b => Boolean(b.isStriker) || (b.name && b.name.includes('*')));
        window.liveStrikeTracker[matchKey] = {
            currentStrikerName: (initialStrikerIdx >= 0) ? batters[initialStrikerIdx].name : batters[0].name,
            battersSnap: {},
            lastOver: ''
        };
    }

    const tracker = window.liveStrikeTracker[matchKey];
    let activeName = tracker.currentStrikerName;

    // Verify current activeName is still at the crease
    const activeIdx = batters.findIndex(b => b.name === activeName);
    if (activeIdx === -1) {
        const sourceIdx = batters.findIndex(b => Boolean(b.isStriker) || (b.name && b.name.includes('*')));
        activeName = (sourceIdx >= 0) ? batters[sourceIdx].name : batters[0].name;
        tracker.currentStrikerName = activeName;
    }

    // 2. Track ball deliveries & runs scored between polls to rotate strike automatically
    if (tracker.battersSnap && Object.keys(tracker.battersSnap).length > 0) {
        let rotated = false;
        let facedBatterName = null;
        let runsScored = 0;

        for (const b of batters) {
            const prev = tracker.battersSnap[b.name];
            if (prev) {
                const curBalls = parseInt(b.balls, 10) || 0;
                const prevBalls = parseInt(prev.balls, 10) || 0;
                const curRuns = parseInt(b.runs, 10) || 0;
                const prevRuns = parseInt(prev.runs, 10) || 0;

                if (curBalls > prevBalls) {
                    facedBatterName = b.name;
                    runsScored = curRuns - prevRuns;
                    break;
                }
            }
        }

        if (facedBatterName) {
            const partner = batters.find(b => b.name !== facedBatterName);
            // If odd runs (1, 3, 5) taken, strike rotates to partner!
            if (runsScored % 2 !== 0 && partner) {
                activeName = partner.name;
                rotated = true;
            } else {
                activeName = facedBatterName;
                rotated = true;
            }
        }

        // Check if over completed (strike rotates at end of over)
        const curOverStr = String((data.liveCrease && data.liveCrease.activeBowler && data.liveCrease.activeBowler.overs) || '');
        if (tracker.lastOver && curOverStr && tracker.lastOver !== curOverStr) {
            const prevO = parseFloat(tracker.lastOver);
            const curO = parseFloat(curOverStr);
            if (Math.floor(curO) > Math.floor(prevO)) {
                const partner = batters.find(b => b.name !== activeName);
                if (partner) {
                    activeName = partner.name;
                    rotated = true;
                }
            }
        }
        if (curOverStr) tracker.lastOver = curOverStr;

        if (rotated) {
            tracker.currentStrikerName = activeName;
        }
    }

    // Save snapshot for next poll
    const newSnap = {};
    for (const b of batters) {
        newSnap[b.name] = { runs: b.runs, balls: b.balls };
    }
    tracker.battersSnap = newSnap;

    let finalIdx = batters.findIndex(b => b.name === activeName);
    return (finalIdx >= 0) ? finalIdx : 0;
}

window.toggleStrike = function(leagueId, matchId, batterName) {
    const matchKey = `${leagueId}_${matchId}`;
    if (!window.liveStrikeTracker) window.liveStrikeTracker = {};
    if (!window.liveStrikeTracker[matchKey]) {
        window.liveStrikeTracker[matchKey] = { currentStrikerName: batterName, battersSnap: {} };
    } else {
        window.liveStrikeTracker[matchKey].currentStrikerName = batterName;
    }
    if (appState.currentMatchData) {
        renderCricinfoLiveTab(appState.currentMatchData);
        safeCreateIcons();
    }
};

function renderLivePlayingXI(data, isPreMatchOnly = false) {
    if (!data) return '';
    const squads = (data.squads && data.squads.length > 0) ? data.squads : [];
    const tossText = data.toss || (data.leadSummary && /toss|opted|batted|fielded|elected/i.test(data.leadSummary) ? data.leadSummary : '') || '';
    const matchState = String(data.state || '').toLowerCase();
    const isUpcoming = matchState === 'pre' || Boolean(data.date && new Date(data.date).getTime() > Date.now());
    const istTimeStr = data.date ? formatMatchTimeIST(data.date) : '';
    const cd = data.date ? computeAnticlockwiseCountdown(data.date) : null;

    if (squads.length === 0) {
        if (isPreMatchOnly) {
            return `
                <div class="hud-glass-panel rounded-2xl p-6 border border-emerald-500/30 text-center space-y-4">
                    <div class="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-500 mx-auto flex items-center justify-center shadow-lg">
                        <i data-lucide="coins" class="w-7 h-7 animate-bounce"></i>
                    </div>
                    <div class="space-y-1">
                        <h3 class="text-base font-black text-slate-900 dark:text-white uppercase tracking-wider font-mono">
                            ${tossText ? 'Toss Result Announced' : 'Toss & Official Playing XI'}
                        </h3>
                        <p class="text-xs text-slate-500 dark:text-gray-400 max-w-lg mx-auto">
                            ${tossText ? 'Playing 11 is being finalized and will refresh here automatically.' : 'Both teams will announce their official Playing 11 immediately after the coin toss (approx. 30 minutes before match start).'}
                        </p>
                    </div>

                    ${tossText ? `
                        <div class="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/50 text-amber-800 dark:text-amber-300 font-bold text-xs sm:text-sm shadow-sm font-sans">
                            <i data-lucide="check-circle-2" class="w-4 h-4 text-amber-500 shrink-0"></i>
                            <span>${tossText}</span>
                        </div>
                    ` : ''}

                    ${isUpcoming && istTimeStr ? `
                        <div class="pt-2 flex items-center justify-center gap-3 flex-wrap text-xs">
                            <span class="px-3 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-[#00ff88] font-mono font-bold">
                                <i data-lucide="calendar" class="w-3.5 h-3.5 inline mr-1 text-emerald-500"></i> ${istTimeStr}
                            </span>
                            ${cd && !cd.isLiveNow ? `
                                <span class="px-3 py-1 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-700 dark:text-blue-300 font-mono font-black">
                                    Starts in: ${cd.text}
                                </span>
                            ` : ''}
                        </div>
                    ` : ''}
                </div>
            `;
        }
        return '';
    }

    const teamCardsHtml = squads.slice(0, 2).map((sq, sqIdx) => {
        const playingXI = (sq.playingXI && sq.playingXI.length > 0) ? sq.playingXI : (sq.players || []).slice(0, 11);
        const bench = (sq.bench && sq.bench.length > 0) ? sq.bench : (sq.fullSquad ? sq.fullSquad.slice(11) : (sq.players || []).slice(11));

        return `
            <div class="hud-glass-panel rounded-2xl p-3.5 sm:p-4 border border-slate-200 dark:border-emerald-500/30 shadow-md space-y-3 flex flex-col bg-white dark:bg-dark-900/90">
                <!-- Team Header Bar -->
                <div class="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-gray-800">
                    <div class="flex items-center space-x-2.5 min-w-0">
                        ${sq.teamLogo ? `
                            <img src="${sq.teamLogo}" class="w-8 h-8 object-contain rounded-lg p-0.5 bg-slate-50 dark:bg-dark-800 border border-slate-200 dark:border-gray-700 shrink-0" onerror="this.style.display='none'">
                        ` : ''}
                        <div class="min-w-0">
                            <h4 class="font-black text-slate-900 dark:text-white text-sm sm:text-base truncate leading-tight">${sq.teamName}</h4>
                            <span class="text-[10px] text-slate-500 dark:text-gray-400 font-mono">Playing 11 (${playingXI.length})</span>
                        </div>
                    </div>
                    <span class="text-[10px] font-mono font-black px-2.5 py-0.5 rounded-full bg-[#00ff88]/15 text-emerald-800 dark:text-[#00ff88] border border-[#00ff88]/40 shadow-2xs shrink-0">
                        PLAYING XI
                    </span>
                </div>

                <!-- 11 Players Grid List -->
                <div class="space-y-1.5 flex-1">
                    ${(() => {
                        let teamWkFound = false;
                        return playingXI.map((p, pIdx) => {
                            const isC = Boolean(p.captain || p.isCaptain || /\(c\)/i.test(p.name) || /\(c\s*&/i.test(p.name));
                            let isWk = Boolean(p.wicketKeeper || p.isWicketKeeper || /\(wk\)/i.test(p.name) || /&\s*wk\)/i.test(p.name));
                            if (isWk) {
                                if (!teamWkFound) {
                                    teamWkFound = true;
                                } else {
                                    isWk = false;
                                }
                            }
                            const cleanPName = p.name.replace(/\s*\([^\)]*\)/g, '').trim();
                            let tag = '';
                            if (isC && isWk) {
                                tag = '<span class="text-[9px] px-1.5 py-0.2 rounded font-black font-mono bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c & wk)</span>';
                            } else if (isC) {
                                tag = '<span class="text-[9px] px-1.5 py-0.2 rounded font-black font-mono bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c)</span>';
                            } else if (isWk) {
                                tag = '<span class="text-[9px] px-1.5 py-0.2 rounded font-black font-mono bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 shrink-0 select-none">(wk)</span>';
                            }

                            return `
                            <div onclick="openPlayerProfile('${p.id || ''}', '${cleanPName.replace(/'/g, "\\'")}')" 
                                 class="flex items-center justify-between p-1.5 sm:p-2 rounded-xl bg-slate-50/80 dark:bg-dark-800/60 border border-slate-200/80 dark:border-gray-800/90 hover:border-emerald-500/60 dark:hover:border-[#00ff88]/60 hover:shadow-xs transition cursor-pointer group/p11" title="View Profile & Stats of ${cleanPName}">
                                <div class="flex items-center space-x-2 truncate min-w-0">
                                    <span class="w-5 h-5 rounded-md bg-slate-200/60 dark:bg-dark-900 border border-slate-300/60 dark:border-gray-700 flex items-center justify-center font-mono text-[10px] font-bold text-slate-500 dark:text-gray-400 shrink-0">${pIdx + 1}</span>
                                    ${renderPlayerAvatar(cleanPName, p.headshot, 'w-6 h-6 rounded-full ring-1 ring-slate-200 dark:ring-gray-700 shrink-0')}
                                    <div class="flex items-center gap-1 truncate min-w-0">
                                        <span class="font-bold text-slate-900 dark:text-white group-hover/p11:text-[#00ff88] group-hover/p11:underline truncate text-xs">${cleanPName}</span>
                                        ${tag}
                                    </div>
                                </div>
                                <span class="text-[10px] text-slate-500 dark:text-gray-400 font-mono font-medium shrink-0 ml-1.5">${p.role || 'Player'}</span>
                            </div>
                        `;
                        }).join('');
                    })()}
                </div>

                <!-- Bench / Substitutes Section (Collapsible Accordion) -->
                ${bench.length > 0 ? `
                    <div class="pt-2 border-t border-slate-200 dark:border-gray-800">
                        <details class="text-xs group/bench">
                            <summary class="cursor-pointer font-bold text-slate-600 dark:text-gray-300 hover:text-emerald-500 flex items-center justify-between py-1 px-2 rounded-lg bg-slate-100/70 dark:bg-dark-800/40 border border-slate-200/80 dark:border-gray-700/60 transition select-none">
                                <span class="flex items-center gap-1.5 font-mono text-[11px]">
                                    <i data-lucide="armchair" class="w-3.5 h-3.5 text-slate-400"></i>
                                    Bench (${bench.length})
                                </span>
                                <span class="text-[9px] font-mono text-emerald-600 dark:text-emerald-400 group-open/bench:rotate-180 transition-transform">▼</span>
                            </summary>
                            <div class="mt-1.5 space-y-1 pl-1 max-h-[180px] overflow-y-auto custom-scrollbar">
                                ${bench.map(p => {
                                    const cleanPName = p.name.replace(/\s*\([^\)]*\)/g, '').trim();
                                    return `
                                        <div onclick="openPlayerProfile('${p.id || ''}', '${cleanPName.replace(/'/g, "\\'")}')"
                                             class="flex items-center justify-between p-1.5 rounded-lg bg-slate-50/50 dark:bg-dark-900/40 border border-slate-100 dark:border-gray-800/60 hover:border-slate-300 dark:hover:border-gray-700 transition cursor-pointer text-xs group/bn">
                                            <div class="flex items-center space-x-2 truncate">
                                                ${renderPlayerAvatar(cleanPName, p.headshot, 'w-5 h-5 rounded-full opacity-80 shrink-0')}
                                                <span class="font-medium text-slate-700 dark:text-gray-300 group-hover/bn:text-emerald-500 truncate text-[11px]">${cleanPName}</span>
                                            </div>
                                            <span class="text-[9px] text-slate-400 font-mono shrink-0 ml-1.5">${p.role || 'Player'}</span>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </details>
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');

    return `
        <div class="hud-glass-panel rounded-2xl p-3 sm:p-4 border border-emerald-500/30 shadow-md space-y-3.5">
            <!-- Header with Coin Toss Update -->
            <div class="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-emerald-500/20">
                <div class="flex items-center space-x-2.5">
                    <div class="w-7 h-7 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-slate-950 font-black shadow-[0_0_12px_rgba(251,191,36,0.6)]">
                        <i data-lucide="coins" class="w-4 h-4 text-slate-950"></i>
                    </div>
                    <div>
                        <h3 class="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider font-mono flex items-center gap-2">
                            <span>Official Playing XI & Toss</span>
                            ${isUpcoming ? '<span class="text-[9px] px-2 py-0.2 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 font-mono">Toss Done</span>' : ''}
                        </h3>
                        ${tossText ? `
                            <p class="text-xs font-bold text-amber-700 dark:text-amber-300 mt-0.5 font-sans">
                                🪙 ${tossText}
                            </p>
                        ` : `
                            <p class="text-[11px] text-slate-500 dark:text-gray-400 font-sans">Official match day squads announced</p>
                        `}
                    </div>
                </div>

                ${isUpcoming && istTimeStr ? `
                    <div class="flex items-center gap-2">
                        <span class="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-[#00ff88] font-mono font-bold text-xs">
                            <i data-lucide="calendar" class="w-3 h-3 inline mr-1 text-emerald-500"></i> ${istTimeStr}
                        </span>
                        ${cd && !cd.isLiveNow ? `
                            <div class="upcoming-countdown-badge px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-700 dark:text-amber-300 font-mono font-black text-xs shadow-xs" data-match-date="${data.date || ''}">
                                <span class="countdown-timer-text">${cd.text}</span>
                            </div>
                        ` : ''}
                    </div>
                ` : ''}
            </div>

            <!-- Two-Column Playing XI Arena -->
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                ${teamCardsHtml}
            </div>
        </div>
    `;
}

function renderCricinfoLiveTab(data) {
    const container = document.getElementById('cricinfo-live-crease-table-container');
    if (!container) return;

    const crease = data.liveCrease;
    const hasBatters = Boolean(crease && crease.batters && crease.batters.length > 0);
    const hasBowler = Boolean(crease && (crease.activeBowler || crease.bowler || (crease.bowlers && crease.bowlers.length > 0)));
    const hasRecentDeliveries = Boolean(crease && crease.recentDeliveries && crease.recentDeliveries.length > 0);
    const hasActivePlay = hasBatters || hasBowler || hasRecentDeliveries;
    const isCompleted = Boolean(data.state && (data.state.toLowerCase() === 'post' || data.state.toLowerCase() === 'final' || data.state.toLowerCase() === 'completed'));

    if (!hasActivePlay && !isCompleted) {
        // Pre-Match or Toss Just Announced: Show the Official Playing XI & Toss as the main centerpiece!
        container.innerHTML = renderLivePlayingXI(data, true);
        const p11Sub = document.getElementById('cricinfo-live-playing11-container');
        if (p11Sub) p11Sub.innerHTML = '';
        safeCreateIcons();
        return;
    }

    if (!crease) return;

    const batters = crease.batters || [];
    const bw = crease.activeBowler || crease.bowler || (crease.bowlers && crease.bowlers[0]);
    const pb = crease.partnerBowler || (crease.bowlers && crease.bowlers[1]);

    let battersHtml = '';
    if (batters.length === 0) {
        battersHtml = `<tr><td colspan="6" class="py-2.5 text-center text-slate-400 text-xs font-medium">No active batters currently on crease.</td></tr>`;
    } else {
        const matchKey = `${data.leagueId}_${data.matchId}`;
        const isMatchCompleted = (data.state && (data.state.toLowerCase() === 'post' || data.state.toLowerCase() === 'final'));
        const strikerIndex = resolveActiveStriker(matchKey, batters, data);

        battersHtml = batters.map((b, idx) => {
            const isFacing = (!isMatchCompleted && idx === strikerIndex);
            const sr = (b.strikeRate && b.strikeRate !== '0.00' && b.strikeRate !== 0) ? b.strikeRate : computeStrikeRate(b.runs, b.balls);
            const isC = Boolean(b.isCaptain || b.captain || /\(c\)/i.test(b.name) || /\(c\s*&/i.test(b.name));
            const isWk = Boolean(b.isWicketKeeper || b.wicketKeeper || /\(wk\)/i.test(b.name) || /&\s*wk\)/i.test(b.name));
            const cleanBName = b.name.replace(/\s*\([^\)]*\)/g, '').trim();
            let bRoleTag = '';
            if (isC && isWk) {
                bRoleTag = '<span class="text-[8.5px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none ml-1">(c & wk)</span>';
            } else if (isC) {
                bRoleTag = '<span class="text-[8.5px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none ml-1">(c)</span>';
            } else if (isWk) {
                bRoleTag = '<span class="text-[8.5px] font-mono font-black px-1 py-0.2 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 shrink-0 select-none ml-1">(wk)</span>';
            }

            return `
                <tr onclick="toggleStrike('${data.leagueId}', '${data.matchId}', '${b.name.replace(/'/g, "\\'")}')" 
                    title="Click to toggle active strike to ${b.name}" 
                    class="cursor-pointer transition ${isFacing ? 'bg-gradient-to-r from-emerald-500/25 via-[#00ff88]/15 to-transparent dark:from-[#00ff88]/20 dark:via-emerald-950/70 dark:to-transparent border-l-4 border-l-[#00ff88] shadow-[0_0_15px_rgba(0,255,136,0.25)] font-bold hover:from-emerald-500/30' : 'hover:bg-slate-50 dark:hover:bg-dark-900/60'}">
                    <td class="py-1 px-1.5 font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                        <div class="flex items-center gap-1 min-w-0">
                            ${isFacing ? `
                                <span class="relative flex h-2 w-2 shrink-0" title="Facing Bowling (On Strike)">
                                    <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00ff88] opacity-80"></span>
                                    <span class="relative inline-flex rounded-full h-2 w-2 bg-[#00ff88] shadow-[0_0_8px_#00ff88]"></span>
                                </span>
                            ` : ''}
                            <div onclick="event.stopPropagation(); openPlayerProfile('${b.id || ''}', '${cleanBName.replace(/'/g, "\\'")}')" 
                                 class="flex items-center gap-1 min-w-0 cursor-pointer hover:opacity-80 transition group/p" title="View Profile & Stats of ${cleanBName}">
                                ${renderPlayerAvatar(cleanBName, b.headshot, 'w-4 h-4 sm:w-5 sm:h-5 group-hover/p:ring-2 group-hover/p:ring-[#00ff88] shrink-0')}
                                <span class="text-[#059669] dark:text-emerald-400 truncate group-hover/p:underline text-[11px] sm:text-xs ${isFacing ? 'font-black text-emerald-700 dark:text-[#00ff88]' : 'font-semibold'}">${cleanBName}</span>
                                ${bRoleTag}
                            </div>
                            ${isFacing ? '<span class="text-[7px] font-black uppercase px-1 py-0.2 rounded bg-[#00ff88]/25 text-emerald-800 dark:text-[#00ff88] border border-[#00ff88]/60 shrink-0 font-mono hidden sm:inline">STRIKE</span>' : ''}
                        </div>
                    </td>
                    <td class="py-1 px-1 text-right font-mono font-black text-xs sm:text-sm ${isFacing ? 'text-emerald-700 dark:text-[#00ff88]' : 'text-slate-900 dark:text-white'}">${b.runs}</td>
                    <td class="py-1 px-1 text-right font-mono font-bold text-[11px] sm:text-xs ${isFacing ? 'text-emerald-800 dark:text-emerald-200' : 'text-slate-700 dark:text-gray-300'}">${b.balls}</td>
                    <td class="py-1 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs ${isFacing ? 'text-emerald-800 dark:text-emerald-200' : 'text-slate-700 dark:text-gray-300'}">${b.fours || 0}</td>
                    <td class="py-1 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs ${isFacing ? 'text-emerald-800 dark:text-emerald-200' : 'text-slate-700 dark:text-gray-300'}">${b.sixes || 0}</td>
                    <td class="py-1 px-1 text-right font-mono font-black text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400">${sr}</td>
                </tr>
            `;
        }).join('');
    }

    const bowlers = [];
    if (bw) bowlers.push(bw);
    if (pb && (!bw || pb.name !== bw.name)) bowlers.push(pb);

    if (bowlers.length > 1) {
        const hasFrac0 = /\.[1-5]$/.test(String(bowlers[0].overs || ''));
        const hasFrac1 = /\.[1-5]$/.test(String(bowlers[1].overs || ''));
        if (hasFrac1 && !hasFrac0) {
            const temp = bowlers[0];
            bowlers[0] = bowlers[1];
            bowlers[1] = temp;
        }
    }

    let bowlersHtml = '';
    if (bowlers.length === 0) {
        bowlersHtml = `<tr><td colspan="6" class="py-2 text-center text-slate-400 text-xs font-medium">No active bowlers currently recorded.</td></tr>`;
    } else {
        const isMatchCompleted = (data.state && (data.state.toLowerCase() === 'post' || data.state.toLowerCase() === 'final'));
        bowlersHtml = bowlers.map((b, idx) => {
            const isBowlingNow = (idx === 0 && !isMatchCompleted);
            const econ = (b.economy && b.economy !== '0.00' && b.economy !== '0') ? b.economy : computeEconomy(b.overs, b.runs);
            const isBwC = Boolean(b.isCaptain || b.captain || /\(c\)/i.test(b.name));
            const cleanBwName = b.name.replace(/\s*\([^\)]*\)/g, '').trim();
            const bwRoleTag = isBwC ? '<span class="text-[8.5px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none ml-1">(c)</span>' : '';

            return `
                <tr class="hover:bg-slate-50 dark:hover:bg-dark-900/60 transition ${isBowlingNow ? 'bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent dark:from-amber-950/50 dark:via-dark-900 border-l-4 border-l-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.2)]' : ''}">
                    <td class="py-1 px-1.5 font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                        <div class="flex items-center gap-1 min-w-0">
                            ${isBowlingNow ? `
                                <span class="relative flex h-2 w-2 shrink-0" title="Currently Bowling (Active Bowler)">
                                    <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-80"></span>
                                    <span class="relative inline-flex rounded-full h-2 w-2 bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,1)]"></span>
                                </span>
                            ` : ''}
                            <div onclick="event.stopPropagation(); openPlayerProfile('${b.id || ''}', '${cleanBwName.replace(/'/g, "\\'")}')" 
                                 class="flex items-center gap-1 min-w-0 cursor-pointer hover:opacity-80 transition group/p" title="View Profile & Stats of ${cleanBwName}">
                                ${renderPlayerAvatar(cleanBwName, b.headshot, 'w-4 h-4 sm:w-5 sm:h-5 group-hover/p:ring-2 group-hover/p:ring-amber-400 shrink-0')}
                                <span class="text-[#059669] dark:text-emerald-400 truncate group-hover/p:underline text-[11px] sm:text-xs ${isBowlingNow ? 'font-black text-amber-700 dark:text-amber-300' : 'font-semibold'}">${cleanBwName}</span>
                                ${bwRoleTag}
                            </div>
                            ${isBowlingNow ? '<span class="text-[7px] font-black uppercase px-1 py-0.2 rounded bg-amber-400/25 text-amber-700 dark:text-amber-300 border border-amber-400/60 shrink-0 font-mono hidden sm:inline">BOWLING</span>' : ''}
                        </div>
                    </td>
                    <td class="py-1 px-1 text-right font-mono font-bold text-[11px] sm:text-xs ${isBowlingNow ? 'text-amber-600 dark:text-amber-300 font-black' : 'text-slate-900 dark:text-white'}">${b.overs}</td>
                    <td class="py-1 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs text-slate-700 dark:text-gray-300">${b.maidens || 0}</td>
                    <td class="py-1 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs text-slate-700 dark:text-gray-300">${b.runs}</td>
                    <td class="py-1 px-1 text-right font-mono font-black text-xs sm:text-sm text-rose-600 dark:text-rose-400">${b.wickets}</td>
                    <td class="py-1 px-1 text-right font-mono font-black text-[11px] sm:text-xs text-slate-900 dark:text-white">${econ}</td>
                </tr>
            `;
        }).join('');
    }

    // Extract FOW List & current total strictly for the CURRENT ACTIVE INNINGS ONLY
    let fowList = [];
    let currentTotalStr = "";
    if (data.innings) {
        const innKeys = Object.keys(data.innings);
        const sortedKeys = innKeys.sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
        if (sortedKeys.length > 0) {
            let activeKey = sortedKeys[sortedKeys.length - 1];
            if (data.currentInnings && data.currentInnings.inningsKey && data.innings[data.currentInnings.inningsKey]) {
                activeKey = String(data.currentInnings.inningsKey);
            }
            const activeInn = data.innings[activeKey];
            if (activeInn) {
                currentTotalStr = activeInn.total || activeInn.runs || "";
                if (Array.isArray(activeInn.fow) && activeInn.fow.length > 0) {
                    fowList = activeInn.fow;
                }
                // Fallback: If fow array is missing, reconstruct from dismissed batsmen
                if (fowList.length === 0 && Array.isArray(activeInn.batsmen)) {
                    const dismissed = activeInn.batsmen.filter(b => {
                        const dis = String(b.dismissal || b.out || '').toLowerCase().trim();
                        return dis && !dis.includes('not out') && !dis.includes('batting') && !dis.includes('yet to bat');
                    });
                    if (dismissed.length > 0) {
                        fowList = dismissed.map((b, idx) => ({
                            player: b.name || b.player || 'Batter',
                            score: b.runs !== undefined ? `${b.runs} (${b.balls || 0}b)` : '',
                            runs: b.runs || 0,
                            dismissal: b.dismissal || '',
                            wicketNumber: idx + 1
                        }));
                    }
                }
            }
        }
    }
    if (fowList.length === 0 && crease && Array.isArray(crease.fowList) && crease.fowList.length > 0) {
        fowList = crease.fowList;
    }

    const liveCRR = data.crr || (crease.crr ? crease.crr : "");
    const last5OversText = computeLast5Overs(crease.recentDeliveries, crease.last10Overs, liveCRR, fowList, currentTotalStr);

    const isTestMatch = Boolean(
        data.isTestMatch || 
        (data.currentInnings && data.currentInnings.isTestMatch) || 
        (data.description && /test|4-day|5-day|championship|shield|ranji|trophy/i.test(data.description)) ||
        (data.title && /test|4-day|5-day/i.test(data.title))
    );

    function resolveTestSessionTitleJS(m) {
        if (!m) return 'This Session';
        const statusDetail = String(m.statusDetail || m.status || '').toLowerCase();
        const daySession = String((m.currentInnings && m.currentInnings.daySession) || '').toLowerCase();
        const sessionField = String(m.session || '').toLowerCase();

        const textToScan = `${statusDetail} ${daySession} ${sessionField}`;
        const sessMatch = textToScan.match(/(?:day\s*\d+\s*[-:]\s*)?([123](?:st|nd|rd)?\s+session|session\s+[123]|first\s+session|second\s+session|third\s+session)/i);
        if (sessMatch) {
            let s = sessMatch[1].toUpperCase();
            if (s.includes('1') || s.includes('FIRST')) return '1ST SESSION';
            if (s.includes('2') || s.includes('SECOND')) return '2ND SESSION';
            if (s.includes('3') || s.includes('THIRD')) return '3RD SESSION';
        }

        if (statusDetail.includes('tea')) return 'SESSION 2 (TEA)';
        if (statusDetail.includes('lunch')) return 'SESSION 1 (LUNCH)';
        if (statusDetail.includes('stumps')) return 'SESSION 3 (STUMPS)';

        const notes = m.notes || [];
        for (let i = notes.length - 1; i >= 0; i--) {
            const nStr = String(notes[i]).toLowerCase();
            if (nStr.includes('tea:')) return '3RD SESSION';
            if (nStr.includes('lunch:')) return '2ND SESSION';
            if (nStr.includes('end of day:') || nStr.includes('stumps:')) return '1ST SESSION';
        }

        return '1ST SESSION';
    }

    function cleanPartnershipDisplay(pship) {
        if (!pship) return 'Unbroken';
        let s = String(pship).trim();
        s = s.replace(/\s*-\s*[A-Za-z].*$/, '').trim();
        if (!/\d+\s*runs?/i.test(s)) {
            const numbers = [...s.matchAll(/(\d+)\*/g)].map(m => parseInt(m[1], 10));
            const tot = numbers.reduce((a, b) => a + b, 0);
            return tot > 0 ? `${tot} runs` : 'Unbroken';
        }
        return s;
    }

    function ensureSessionRunRate(sessionStr, liveCRR) {
        if (!sessionStr || sessionStr === '-') return '-';
        let s = String(sessionStr).trim();

        const runsM = s.match(/(\d+)\s*runs?/i);
        const ovM = s.match(/\((\d+(?:\.\d+)?)\s*ov/i);
        
        if (runsM && ovM) {
            const rVal = parseFloat(runsM[1]);
            const ovVal = ovM[1];
            const calcSessionRR = computeEconomy(ovVal, rVal);
            if (calcSessionRR && calcSessionRR !== '0.00') {
                if (s.toLowerCase().includes('rr:')) {
                    return s.replace(/RR:\s*[\d\.]+/i, `RR: ${calcSessionRR}`);
                } else {
                    return s.replace(/\((\d+(?:\.\d+)?\s*ov)\)/i, `($1, RR: ${calcSessionRR})`);
                }
            }
        }

        return s;
    }

    const isMatchCompleted = Boolean(data.state && (data.state.toLowerCase() === 'post' || data.state.toLowerCase() === 'final' || data.state.toLowerCase() === 'completed'));

    const testSessionTitle = isTestMatch ? resolveTestSessionTitleJS(data) : 'Last 5 Overs';
    const testSessionCalculated = computeTestSessionJS(data.notes, currentTotalStr, liveCRR);
    let sessionWidgetTitle = isTestMatch ? testSessionTitle : 'Last 5 Overs';
    let sessionWidgetIcon = isTestMatch ? 'clock' : 'activity';
    const rawSessionVal = isTestMatch 
        ? (crease.thisSession || data.thisSession || testSessionCalculated || last5OversText) 
        : last5OversText;
    let sessionWidgetValue = ensureSessionRunRate(rawSessionVal, liveCRR);

    if (isMatchCompleted) {
        sessionWidgetTitle = 'Match Result';
        sessionWidgetIcon = 'award';
        sessionWidgetValue = (data.leadSummary && !data.leadSummary.toLowerCase().includes('lead by') && !data.leadSummary.toLowerCase().includes('trail by')) 
            ? data.leadSummary 
            : (data.statusDetail || 'Match Completed');
    }

    const lastWkt = (fowList && fowList.length > 0) ? fowList[fowList.length - 1] : null;
    const rawPartnership = crease.partnership || 
        (crease.currentPartnership ? `${crease.currentPartnership.runs} runs (${crease.currentPartnership.balls || 0}b)` : '');
    const formattedPartnership = cleanPartnershipDisplay(rawPartnership);

    let fowItemsHtml = '';
    if (!fowList || fowList.length === 0) {
        fowItemsHtml = `<div class="col-span-full text-emerald-800/60 dark:text-emerald-400/60 text-xs py-2 italic text-center">No wickets fallen in this innings yet.</div>`;
    } else {
        fowItemsHtml = fowList.map((w, idx) => {
            const ordinals = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"];
            const wNum = w.wicketNumber || parseInt(w.wicket, 10) || (idx + 1);
            let sc = w.score;
            if (!sc || sc.toLowerCase().startsWith('wkt')) {
                sc = (w.runs !== undefined && w.runs !== '') ? `${w.runs}/${wNum}` : (wNum ? `Wkt ${wNum}` : 'Wkt');
            }
            const pName = w.player || w.name || 'Wicket';
            const ov = w.overs ? `${w.overs} ov` : '';
            return `
                <div class="px-2 py-1 rounded-lg bg-emerald-500/5 dark:bg-emerald-950/40 border border-emerald-500/20 text-[11px] font-sans flex items-center justify-between gap-1 shadow-2xs hover:border-emerald-500/50 transition min-w-0">
                    <div class="flex items-center gap-1 truncate min-w-0">
                        <span class="px-1.5 py-0.2 rounded bg-rose-50 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400 font-mono font-black text-[10px] border border-rose-200 dark:border-rose-900/60 shrink-0">${sc}</span>
                        <span class="font-bold text-slate-800 dark:text-gray-200 truncate text-[11px]" title="${pName}">${pName}</span>
                    </div>
                    ${ov ? `<span class="text-[9px] font-mono text-slate-400 dark:text-emerald-400/80 shrink-0 font-bold">(${ov})</span>` : ''}
                </div>
            `;
        }).join('');
    }

    container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
            <!-- LEFT 7 COLS: Batters Arena & Bowlers Command -->
            <div class="lg:col-span-7 flex flex-col space-y-2.5">
                <!-- Batters Arena (Top Half of Left) -->
                <div class="hud-glass-panel rounded-xl overflow-hidden border border-emerald-500/30 shadow-xs flex-1 flex flex-col">
                    <div class="bg-gradient-to-r from-emerald-600 to-teal-700 px-3 py-1.5 text-white text-[11px] font-black uppercase tracking-wider flex items-center justify-between border-b border-emerald-500/40">
                        <div class="flex items-center gap-1.5 font-mono">
                            <i data-lucide="crosshair" class="w-3.5 h-3.5 text-emerald-300"></i>
                            <span>Batters Arena</span>
                        </div>
                        <span class="text-[9px] text-emerald-200 font-mono font-bold">Click row to set Strike</span>
                    </div>
                    <div class="overflow-x-auto custom-scrollbar flex-1">
                        <table class="cricinfo-table text-left w-full">
                            <thead>
                                <tr>
                                    <th class="py-1 px-2.5 text-xs font-black">Batter</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">R</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">B</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">4s</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">6s</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">SR</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${battersHtml}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Bowlers Command (Bottom Half of Left) -->
                <div class="hud-glass-panel rounded-xl overflow-hidden border border-emerald-500/30 shadow-xs flex-1 flex flex-col">
                    <div class="bg-gradient-to-r from-emerald-700 to-teal-800 px-3 py-1 text-white text-[11px] font-black uppercase tracking-wider flex items-center justify-between border-b border-emerald-500/40">
                        <div class="flex items-center gap-1.5 font-mono">
                            <i data-lucide="shield" class="w-3.5 h-3.5 text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]"></i>
                            <span>Bowlers Command</span>
                        </div>
                        <span class="text-[9px] text-emerald-200 font-mono font-bold">Active Spell</span>
                    </div>
                    <div class="overflow-x-auto custom-scrollbar flex-1">
                        <table class="cricinfo-table text-left w-full">
                            <thead>
                                <tr>
                                    <th class="py-1 px-2.5 text-xs font-black">Bowler</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">O</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">M</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">R</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">W</th>
                                    <th class="py-1 px-2 text-right text-xs font-black">ECO</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${bowlersHtml}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- RIGHT 5 COLS: Match Pulse & Structured Telemetry Box -->
            <div class="lg:col-span-5 hud-glass-panel rounded-xl border border-emerald-500/30 shadow-xs flex flex-col overflow-hidden">
                <!-- Header -->
                <div class="bg-gradient-to-r from-emerald-600 to-teal-700 px-3 py-1 text-white text-[11px] font-black uppercase tracking-wider flex items-center justify-between border-b border-emerald-500/40">
                    <span class="flex items-center gap-1.5 font-mono">
                        <i data-lucide="activity" class="w-3.5 h-3.5 text-[#00ff88] drop-shadow-[0_0_6px_#00ff88]"></i> Match Pulse & Telemetry
                    </span>
                    <span class="text-[10px] font-mono font-bold text-slate-200 dark:text-[#00ff88]">Live Synced</span>
                </div>

                <!-- Structured Telemetry Rows (No blank box) -->
                <div class="p-2.5 space-y-2 flex-1 flex flex-col justify-start">
                    <!-- 1. Session / Last 5 Overs Micro-Bar -->
                    <div class="py-1.5 px-2.5 rounded-lg border border-amber-400/40 dark:border-amber-400/50 bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent dark:from-amber-950/50 dark:via-dark-900 flex items-center justify-between gap-2 shadow-[0_0_12px_rgba(251,191,36,0.12)]">
                        <div class="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 shrink-0 font-mono">
                            <i data-lucide="${sessionWidgetIcon}" class="w-3.5 h-3.5 text-amber-500 drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]"></i>
                            <span>${sessionWidgetTitle}</span>
                        </div>
                        <div class="font-mono font-bold text-xs text-slate-800 dark:text-gray-100 truncate text-right" title="${sessionWidgetValue}">
                            ${sessionWidgetValue}
                        </div>
                    </div>

                    <!-- 2. Last Batter Out Micro-Bar -->
                    ${(() => {
                        let lastOutText = "";
                        const directLast = (crease && (crease.lastWicket || crease.lastDismissal)) ? String(crease.lastWicket || crease.lastDismissal).trim() : "";
                        if (directLast) {
                            lastOutText = directLast;
                        } else if (fowList && fowList.length > 0) {
                            const lastF = fowList[fowList.length - 1];
                            const pName = lastF.player || lastF.name || "Wicket";
                            const dism = lastF.dismissal ? ` ${lastF.dismissal}` : "";
                            const sc = lastF.score ? ` • ${lastF.score}` : (lastF.runs !== undefined ? ` • ${lastF.runs}` : "");
                            const ov = lastF.overs ? ` (${lastF.overs} ov)` : "";
                            lastOutText = `${pName}${dism}${sc}${ov}`.trim();
                        }

                        // Enrich with catcher & bowler details from batting scorecard if missing
                        if (data.innings) {
                            const innKeys = Object.keys(data.innings).sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
                            if (innKeys.length > 0) {
                                let activeKey = innKeys[innKeys.length - 1];
                                if (data.currentInnings && data.currentInnings.inningsKey && data.innings[data.currentInnings.inningsKey]) {
                                    activeKey = String(data.currentInnings.inningsKey);
                                }
                                const activeInn = data.innings[activeKey];
                                if (activeInn && Array.isArray(activeInn.batsmen)) {
                                    const dismissed = activeInn.batsmen.filter(b => {
                                        const dis = String(b.dismissal || b.out || '').toLowerCase().trim();
                                        return dis && !dis.includes('not out') && !dis.includes('batting') && !dis.includes('yet to bat');
                                    });
                                    if (dismissed.length > 0) {
                                        const lastDismissed = dismissed[dismissed.length - 1];
                                        const bName = lastDismissed.name || lastDismissed.player || 'Batter';
                                        const dism = lastDismissed.dismissal ? ` ${lastDismissed.dismissal}` : '';
                                        const r = lastDismissed.runs !== undefined ? ` • ${lastDismissed.runs}` : '';
                                        const b = lastDismissed.balls ? ` (${lastDismissed.balls}b)` : '';
                                        if (!lastOutText || (!lastOutText.includes(' b ') && !lastOutText.includes('c ') && !lastOutText.includes('lbw') && !lastOutText.includes('run out'))) {
                                            lastOutText = `${bName}${dism}${r}${b}`.trim();
                                        }
                                    }
                                }
                            }
                        }

                        if (!lastOutText) {
                            lastOutText = "No wickets fallen in this innings yet";
                        }
                        return `
                            <div class="py-1.5 px-2.5 rounded-lg border border-rose-500/30 dark:border-rose-500/40 bg-gradient-to-r from-rose-500/10 via-rose-500/5 to-transparent dark:from-rose-950/40 dark:via-dark-900 flex items-center justify-between gap-2 shadow-[0_0_10px_rgba(255,0,85,0.1)]">
                                <div class="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-rose-700 dark:text-[#ff4d6d] shrink-0 font-mono">
                                    <i data-lucide="user-x" class="w-3.5 h-3.5 text-rose-500 drop-shadow-[0_0_6px_rgba(255,0,85,0.8)]"></i>
                                    <span>Last Out</span>
                                </div>
                                <div class="font-semibold text-xs text-slate-800 dark:text-gray-200 truncate text-right font-sans" title="${lastOutText}">
                                    ${lastOutText}
                                </div>
                            </div>
                        `;
                    })()}

                    <!-- 3. Current Partnership Micro-Bar -->
                    <div class="py-1.5 px-2.5 rounded-lg border-2 border-[#00ff88]/60 border-l-4 border-l-[#00ff88] bg-gradient-to-r from-[#00ff88]/15 via-emerald-500/10 to-transparent dark:from-emerald-950/70 dark:via-dark-900 flex items-center justify-between gap-2 shadow-[0_0_20px_rgba(0,255,136,0.25)]">
                        <div class="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-800 dark:text-[#00ff88] shrink-0 font-mono">
                            <i data-lucide="users" class="w-3.5 h-3.5 text-[#00ff88] drop-shadow-[0_0_6px_#00ff88]"></i>
                            <span>Partnership</span>
                        </div>
                        <div class="font-extrabold text-xs text-emerald-800 dark:text-[#00ff88] drop-shadow-[0_0_6px_rgba(0,255,136,0.5)] truncate text-right font-sans" title="${formattedPartnership}">
                            ${formattedPartnership}
                        </div>
                    </div>

                    <!-- 4. Fall of Wickets (FOW) Section (Visible on Desktop Live view, on Mobile available under Scorecard tab) -->
                    <div class="pt-1.5 border-t border-emerald-500/20 flex-1 flex-col min-h-0 hidden lg:flex">
                        <div class="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300 pb-1 mb-1 font-mono">
                            <span class="flex items-center gap-1">
                                <i data-lucide="shield-alert" class="w-3.5 h-3.5 text-rose-500 drop-shadow-[0_0_6px_rgba(255,0,85,0.8)]"></i> Fall of Wickets (FOW)
                            </span>
                            <span class="font-mono text-[10px] text-rose-600 dark:text-[#ff4d6d] font-bold drop-shadow-[0_0_6px_rgba(255,0,85,0.5)]">${fowList.length > 0 ? `${fowList.length} ${fowList.length === 1 ? 'Wkt' : 'Wkts'} Fallen` : 'No Wickets'}</span>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 overflow-y-auto max-h-[160px] custom-scrollbar pr-0.5">
                            ${fowItemsHtml}
                        </div>
                    </div>
                </div>

            </div>
        </div>
    `;

    const p11Sub = document.getElementById('cricinfo-live-playing11-container');
    if (p11Sub) {
        p11Sub.innerHTML = renderLivePlayingXI(data, false);
    }
    safeCreateIcons();
}

function renderRecentOversHTML(data) {
    const crease = data.liveCrease || {};
    const recentOvers = data.recentOvers || crease.recentOvers || [];

    function getBallBadge(symbol, shortText = '') {
        const raw = String(symbol !== undefined && symbol !== null ? symbol : '0').trim();
        let displayChar = raw;
        let badgeCls = 'bg-slate-200/90 dark:bg-dark-800 text-slate-700 dark:text-gray-300 border border-slate-300/80 dark:border-gray-700';

        const numRun = parseInt(raw, 10);
        if (!isNaN(numRun)) {
            if (numRun === 0) {
                displayChar = '0';
                badgeCls = 'bg-slate-200/90 dark:bg-dark-800 text-slate-600 dark:text-gray-300 border border-slate-300/80 dark:border-gray-700';
            } else if (numRun === 4) {
                displayChar = '4';
                badgeCls = 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black shadow-xs ring-1 ring-blue-400/40';
            } else if (numRun === 6) {
                displayChar = '6';
                badgeCls = 'bg-gradient-to-br from-purple-600 to-pink-600 text-white font-black shadow-xs ring-1 ring-purple-400/40 animate-pulse';
            } else {
                displayChar = String(numRun);
                badgeCls = 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-black border border-emerald-500/40 shadow-2xs';
            }
        } else if (raw.toUpperCase() === 'W' || (raw.toLowerCase().includes('w') && !raw.toLowerCase().includes('wd'))) {
            displayChar = 'W';
            badgeCls = 'bg-gradient-to-br from-rose-600 to-red-700 text-white font-black shadow-sm ring-1 ring-rose-400/60';
        } else if (raw.toLowerCase().includes('wd') || raw.toLowerCase().includes('nb')) {
            displayChar = raw;
            badgeCls = 'bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold border border-amber-500/40';
        } else if (raw === '.' || raw === '•') {
            displayChar = '0';
            badgeCls = 'bg-slate-200/90 dark:bg-dark-800 text-slate-600 dark:text-gray-300 border border-slate-300/80 dark:border-gray-700';
        }

        let tooltip = `${displayChar === '0' ? '0 runs (Dot ball)' : (displayChar + (displayChar === '1' ? ' run' : ' runs'))}`;
        if (displayChar === 'W') tooltip = 'Wicket';
        if (displayChar === '4') tooltip = 'Boundary Four';
        if (displayChar === '6') tooltip = 'Maximum Six';
        if (displayChar.includes('wd')) tooltip = 'Wide Delivery';
        if (displayChar.includes('nb')) tooltip = 'No Ball';

        return `<span title="${tooltip}" class="w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center text-xs sm:text-sm font-mono font-black select-none cursor-default transition-all transform hover:scale-110 shadow-xs shrink-0 ${badgeCls}">${displayChar}</span>`;
    }

    const allBallElements = [];

    if (recentOvers && recentOvers.length > 0) {
        recentOvers.forEach((o, oIdx) => {
            if (oIdx > 0) {
                allBallElements.push(`<span class="h-5 w-[2px] bg-slate-300/80 dark:bg-emerald-500/40 rounded-full mx-1 shrink-0 self-center" title="Over End"></span>`);
            }
            (o.balls || []).forEach(b => {
                allBallElements.push(getBallBadge(b.symbol, b.shortText || b.text));
            });
        });
    } else {
        const deliveries = crease.recentDeliveries || [];
        if (deliveries.length > 0) {
            deliveries.forEach(d => {
                if (d === '|') {
                    allBallElements.push(`<span class="h-5 w-[2px] bg-slate-300/80 dark:bg-emerald-500/40 rounded-full mx-1 shrink-0 self-center" title="Over End"></span>`);
                } else {
                    allBallElements.push(getBallBadge(d));
                }
            });
        }
    }

    if (allBallElements.length === 0) {
        return `<span class="text-slate-400 dark:text-emerald-400/60 text-xs font-medium italic">Ball-by-ball entries will appear as play progresses.</span>`;
    }

    return allBallElements.join('');
}

// -------------------------------------------------------------
// MATCH COVERAGE TAB (As in Cricinfo Screenshot)
// -------------------------------------------------------------

function renderMatchCoverageTab(data) {
    const container = document.getElementById('match-coverage-list');
    if (!container) return;

    const news = data.news || [];
    if (news.length === 0) {
        container.innerHTML = `
            <div class="col-span-2 text-center py-8 text-slate-400 text-xs">
                <i data-lucide="newspaper" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
                <p>No news articles published for this match yet.</p>
            </div>
        `;
        safeCreateIcons();
        return;
    }

    container.innerHTML = news.map(item => `
        <div class="flex space-x-3 p-3 rounded-lg border border-slate-200 dark:border-gray-800 bg-white dark:bg-dark-900/60 hover:border-[#059669] transition cursor-pointer" onclick="${item.link ? `window.open('${item.link}', '_blank')` : ''}">
            ${item.image ? `
                <div class="w-24 h-16 rounded overflow-hidden shrink-0 bg-slate-100 dark:bg-dark-800 border border-slate-200 dark:border-gray-700">
                    <img src="${item.image}" class="w-full h-full object-cover" alt="" onerror="this.style.display='none'">
                </div>
            ` : ''}
            <div class="flex-1 space-y-1">
                <h4 class="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug hover:text-[#059669] dark:hover:text-emerald-400 transition">
                    ${item.headline}
                </h4>
                <p class="text-[11px] text-slate-500 dark:text-gray-400 line-clamp-2">${item.description || ''}</p>
            </div>
        </div>
    `).join('');
    safeCreateIcons();
}

// -------------------------------------------------------------
// Scorecard Tab
// -------------------------------------------------------------

function renderScorecardTab(data) {
    const inningsData = data.innings || {};
    const innKeys = Object.keys(inningsData);

    const selectorContainer = document.getElementById('innings-selector-container');
    if (!selectorContainer) return;

    if (innKeys.length === 0) {
        selectorContainer.innerHTML = `<span class="text-xs text-gray-500">No innings data recorded yet.</span>`;
        document.getElementById('batting-table-body').innerHTML = `<tr><td colspan="7" class="py-6 text-center text-gray-500">Scorecard will appear once play begins.</td></tr>`;
        document.getElementById('bowling-table-body').innerHTML = `<tr><td colspan="6" class="py-6 text-center text-gray-500">No bowling data.</td></tr>`;
        const ytbC = document.getElementById('yet-to-bat-container');
        if (ytbC) ytbC.innerHTML = '';
        const fowC = document.getElementById('fow-cards-container');
        if (fowC) fowC.innerHTML = '';
        const partC = document.getElementById('partnerships-cards-container');
        if (partC) partC.innerHTML = '';
        return;
    }

    const isMatchLive = Boolean(data.statusDetail && (
        data.statusDetail.toLowerCase().includes('live') || 
        data.statusDetail.toLowerCase().includes('in') || 
        data.statusDetail.toLowerCase().includes('opt') || 
        data.statusDetail.toLowerCase().includes('trail') || 
        data.statusDetail.toLowerCase().includes('lead') || 
        data.statusDetail.toLowerCase().includes('need') ||
        (data.state && (data.state.toLowerCase() === 'in' || data.state.toLowerCase() === 'live'))
    ));
    let liveInnKey = innKeys[innKeys.length - 1];
    if (data.currentInnings) {
        if (typeof data.currentInnings === 'object' && data.currentInnings.inningsNumber) {
            liveInnKey = String(data.currentInnings.inningsNumber);
        } else if (typeof data.currentInnings === 'string' || typeof data.currentInnings === 'number') {
            liveInnKey = String(data.currentInnings);
        }
    }

    if (!appState.activeInningsKey || !inningsData[appState.activeInningsKey]) {
        appState.activeInningsKey = liveInnKey;
    }

    selectorContainer.innerHTML = innKeys.map((k, idx) => {
        const inn = inningsData[k];
        const isActive = (k === appState.activeInningsKey);
        const isLiveInning = (k === liveInnKey && isMatchLive);
        const ordinals = ["1st", "2nd", "3rd", "4th"];
        const kNum = parseInt(k, 10);
        const innOrd = (kNum >= 1 && kNum <= 4) ? ordinals[kNum - 1] : `${k}th`;
        const innTitle = inn.teamName ? `${innOrd} Innings (${inn.teamName})` : `${innOrd} Innings`;

        const matchingComp = data.competitors ? data.competitors.find(c => {
            const cN = c.name.toLowerCase();
            const iN = (inn.teamName || '').toLowerCase();
            return cN.includes(iN.split(' ')[0]) || iN.includes(cN.split(' ')[0]);
        }) : null;
        const compLogo = matchingComp ? matchingComp.logo : '';

        return `
            <button onclick="switchInnings('${k}')" 
                    class="px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-2 relative ${
                        isActive 
                            ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md ring-2 ring-emerald-400 font-black' 
                            : isLiveInning
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-2 border-emerald-500/60 hover:bg-emerald-500/20'
                                : 'bg-slate-100 dark:bg-dark-900 text-slate-600 dark:text-gray-400 hover:text-[#059669] dark:hover:text-white border border-slate-200 dark:border-gray-800'
                    }">
                ${renderTeamLogo(inn.teamName || 'Team', compLogo, 'w-4 h-4')}
                <span>${innTitle}</span>
                ${isLiveInning ? `
                    <span class="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full font-mono font-black uppercase ${isActive ? 'bg-rose-600 text-white shadow-xs' : 'bg-rose-500/10 text-rose-500 border border-rose-500/30'}">
                        <span class="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping"></span>
                        LIVE
                    </span>
                ` : `
                    <span class="text-[9px] px-1.5 py-0.5 rounded font-mono font-bold uppercase ${isActive ? 'bg-slate-700/80 text-white' : 'bg-slate-200/80 dark:bg-dark-800 text-slate-500 dark:text-gray-400'}">Done</span>
                `}
            </button>
        `;
    }).join('');

    renderActiveInningsScorecard(inningsData[appState.activeInningsKey], data);
}

function switchInnings(innKey) {
    appState.activeInningsKey = innKey;
    if (appState.currentMatchData && appState.currentMatchData.innings) {
        renderScorecardTab(appState.currentMatchData);
        if (appState.currentMatchData.analytics) {
            renderAnalyticsTab(appState.currentMatchData);
        }
    }
}

function renderActiveInningsScorecard(inn, matchData) {
    if (!inn) return;
    const isMatchLive = Boolean(matchData && matchData.statusDetail && (
        matchData.statusDetail.toLowerCase().includes('live') || 
        matchData.statusDetail.toLowerCase().includes('in') || 
        matchData.statusDetail.toLowerCase().includes('opt') || 
        matchData.statusDetail.toLowerCase().includes('trail') || 
        matchData.statusDetail.toLowerCase().includes('lead') || 
        matchData.statusDetail.toLowerCase().includes('need')
    ));

    const batBody = document.getElementById('batting-table-body');
    if (batBody) {
        if (!inn.batting || inn.batting.length === 0) {
            batBody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400 text-sm font-medium">No batting records for this innings.</td></tr>`;
        } else {
            batBody.innerHTML = (() => {
                let batWkFound = false;
                return inn.batting.map(b => {
                    const sr = (b.strikeRate && b.strikeRate !== '0.00') ? b.strikeRate : computeStrikeRate(b.runs, b.balls);
                    const dismissalHtml = formatDismissalHTML(b.dismissal, b.isNotOut);
                    const safeName = escapeQuotes(b.name);

                    const isC = Boolean(b.isCaptain || b.captain || /\(c\)/i.test(b.name) || /\(c\s*&/i.test(b.name));
                    let isWk = Boolean(b.isWicketKeeper || b.wicketKeeper || /\(wk\)/i.test(b.name) || /&\s*wk\)/i.test(b.name));
                    if (isWk) {
                        if (!batWkFound) {
                            batWkFound = true;
                        } else {
                            isWk = false;
                        }
                    }
                    const cleanDisplayName = b.name.replace(/\s*\([^\)]*\)/g, '').trim();
                    let roleTag = '';
                    if (isC && isWk) {
                        roleTag = '<span class="text-[9.5px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none ml-1">(c & wk)</span>';
                    } else if (isC) {
                        roleTag = '<span class="text-[9.5px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none ml-1">(c)</span>';
                    } else if (isWk) {
                        roleTag = '<span class="text-[9.5px] font-mono font-black px-1 py-0.2 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 shrink-0 select-none ml-1">(wk)</span>';
                    }

                return `
                    <tr class="hover:bg-slate-50 dark:hover:bg-dark-900/60 transition border-b border-slate-100 dark:border-gray-800/80">
                        <td class="py-2 px-2 text-left align-top" style="width: 44%;">
                            <div class="flex items-start gap-1.5 min-w-0">
                                <div onclick="openPlayerProfile('${b.id || ''}', '${safeName}')" 
                                     class="flex items-start gap-1.5 min-w-0 cursor-pointer hover:opacity-80 transition group/p w-full" title="View Profile & Stats of ${b.name}">
                                    ${renderPlayerAvatar(cleanDisplayName, b.headshot, 'w-4 h-4 sm:w-5 sm:h-5 group-hover/p:ring-2 group-hover/p:ring-[#00ff88] shrink-0 mt-0.5')}
                                    <div class="min-w-0 flex-1">
                                        <div class="flex items-center gap-1 flex-wrap">
                                            <span class="font-bold text-slate-900 dark:text-white group-hover/p:text-[#00ff88] group-hover/p:underline text-xs sm:text-sm truncate">${cleanDisplayName}</span>
                                            ${roleTag}
                                            ${b.isNotOut ? '<span class="text-rose-600 font-black text-xs shrink-0">*</span>' : ''}
                                        </div>
                                        <div class="text-[10px] text-slate-500 dark:text-gray-400 mt-0.5 leading-snug break-words">
                                            ${dismissalHtml}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </td>
                        <td class="py-2 px-1 text-right font-mono font-black text-xs sm:text-sm text-slate-900 dark:text-white align-top" style="width: 11%;">${b.runs}</td>
                        <td class="py-2 px-1 text-right font-mono font-bold text-[11px] sm:text-xs text-slate-700 dark:text-gray-300 align-top" style="width: 11%;">${b.balls}</td>
                        <td class="py-2 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs text-slate-700 dark:text-gray-300 align-top" style="width: 11%;">${b.fours || 0}</td>
                        <td class="py-2 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs text-slate-700 dark:text-gray-300 align-top" style="width: 11%;">${b.sixes || 0}</td>
                        <td class="py-2 px-1 text-right font-mono font-black text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 align-top" style="width: 12%;">${sr}</td>
                    </tr>
                `;
            }).join('');
            })();
        }
    }

    const extrasElem = document.getElementById('extras-text');
    const totalElem = document.getElementById('total-text');
    if (extrasElem) {
        let extVal = (inn.extras || '').trim();
        if (extVal.startsWith('(')) {
            const nums = extVal.match(/\d+/g);
            if (nums) {
                const sumExtras = nums.reduce((acc, n) => acc + parseInt(n, 10), 0);
                extVal = `${sumExtras} ${extVal}`;
            }
        } else if (/^\d+\(/.test(extVal)) {
            extVal = extVal.replace(/^(\d+)\(/, '$1 (');
        }
        if (!extVal || extVal === '-') {
            extVal = '0';
        }
        extrasElem.textContent = extVal;
    }
    if (totalElem) totalElem.textContent = formatScorecardTotalWithRR(inn.total, inn.runs);

    // Render Yet to Bat / Did Not Bat (Strictly Playing XI only)
    const yetToBatContainer = document.getElementById('yet-to-bat-container');
    if (yetToBatContainer) {
        let ytbList = (inn && Array.isArray(inn.yetToBat) && inn.yetToBat.length > 0) ? inn.yetToBat : [];

        // If backend did not provide yetToBat, find squad using batter overlap (or stem match)
        if (ytbList.length === 0 && matchData && Array.isArray(matchData.squads) && matchData.squads.length > 0) {
            const battedNames = (inn.batting || []).map(b => (b.name || '').toLowerCase().trim());
            let bestSquad = null;
            let maxOverlap = -1;

            for (const sq of matchData.squads) {
                const sqPlayers = (sq.playingXI && sq.playingXI.length > 0) ? sq.playingXI : (sq.players || []);
                let overlap = 0;
                for (const b of battedNames) {
                    if (sqPlayers.some(p => {
                        const pn = (p.name || '').toLowerCase().trim();
                        return pn && b && (pn === b || pn.includes(b) || b.includes(pn));
                    })) {
                        overlap++;
                    }
                }
                if (overlap > maxOverlap) {
                    maxOverlap = overlap;
                    bestSquad = sq;
                }
            }

            if (!bestSquad || maxOverlap <= 0) {
                const innTeam = (inn.teamName || '').toLowerCase().replace(/\b(women|men|xi|2nd|u19|u-19|a\b|team)\b/g, '').replace(/[^a-z0-9]/g, '');
                bestSquad = matchData.squads.find(sq => {
                    const sqTeam = (sq.teamName || '').toLowerCase().replace(/\b(women|men|xi|2nd|u19|u-19|a\b|team)\b/g, '').replace(/[^a-z0-9]/g, '');
                    return sqTeam && innTeam && (sqTeam === innTeam || sqTeam.includes(innTeam) || innTeam.includes(sqTeam));
                }) || null;
            }

            if (bestSquad) {
                const cand = (bestSquad.playingXI && bestSquad.playingXI.length > 0) ? bestSquad.playingXI : (bestSquad.players || []);
                ytbList = cand.filter(p => {
                    const pName = (p.name || '').toLowerCase().trim();
                    return !battedNames.some(b => b === pName || (b.length > 3 && pName.includes(b)) || (pName.length > 3 && b.includes(pName)));
                }).map(p => ({
                    id: p.id || '',
                    name: p.name || 'Player',
                    role: p.role || 'Player',
                    captain: p.captain,
                    wicketKeeper: p.wicketKeeper,
                    isCaptain: p.isCaptain,
                    isWicketKeeper: p.isWicketKeeper,
                    headshot: p.headshot || ''
                }));
            }
        }

        const battedCount = (inn && inn.batting) ? inn.batting.length : 0;
        const maxExpectedYtb = Math.max(0, 11 - battedCount);
        if (ytbList.length > maxExpectedYtb && maxExpectedYtb > 0) {
            ytbList = ytbList.slice(0, maxExpectedYtb);
        }

        if (ytbList && ytbList.length > 0) {
            const isLiveInn = (inn.inningsNumber === String(appState.activeInningsKey) && isMatchLive);
            const sectionTitle = isLiveInn ? 'Yet to Bat' : 'Did Not Bat';
            const badgeColor = isLiveInn ? 'bg-emerald-500/10 text-emerald-600 dark:text-[#00ff88] border-emerald-500/30' : 'bg-slate-100 dark:bg-dark-800 text-slate-600 dark:text-gray-400 border-slate-200 dark:border-gray-700';

            yetToBatContainer.innerHTML = `
                <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-dark-900/80 border border-slate-200/90 dark:border-gray-800 shadow-2xs">
                    <div class="flex items-center justify-between gap-2 mb-2.5">
                        <div class="text-[11px] font-mono uppercase font-black tracking-wider flex items-center gap-1.5 text-slate-700 dark:text-gray-200">
                            <i data-lucide="users" class="w-3.5 h-3.5 text-emerald-500"></i>
                            <span>${sectionTitle}</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${badgeColor}">
                                ${ytbList.length} Upcoming Batter${ytbList.length === 1 ? '' : 's'}
                            </span>
                        </div>
                        <span class="text-[10px] text-slate-400 font-mono">Playing 11</span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${(() => {
                            let ytbWkFound = false;
                            return ytbList.map(p => {
                                const isC = Boolean(p.isCaptain || p.captain || /\(c\)/i.test(p.name));
                                let isWk = Boolean(p.isWicketKeeper || p.wicketKeeper || /\(wk\)/i.test(p.name));
                                if (isWk) {
                                    if (!ytbWkFound) {
                                        ytbWkFound = true;
                                    } else {
                                        isWk = false;
                                    }
                                }
                                const cleanPName = p.name.replace(/\s*\([^\)]*\)/g, '').trim();
                                let ytbTag = '';
                                if (isC && isWk) {
                                    ytbTag = '<span class="text-[9px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c & wk)</span>';
                                } else if (isC) {
                                    ytbTag = '<span class="text-[9px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c)</span>';
                                } else if (isWk) {
                                    ytbTag = '<span class="text-[9px] font-mono font-black px-1 py-0.2 rounded bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 shrink-0 select-none">(wk)</span>';
                                }
                                return `
                                <div onclick="openPlayerProfile('${p.id || ''}', '${cleanPName.replace(/'/g, "\\'")}')" 
                                     class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-dark-800 border border-slate-200/90 dark:border-gray-700/80 hover:border-emerald-500 hover:shadow-xs transition cursor-pointer group/ytb" 
                                     title="View Profile & Stats of ${cleanPName}">
                                    ${renderPlayerAvatar(cleanPName, p.headshot, 'w-5 h-5 rounded-full object-cover object-top border border-emerald-500/30 shrink-0 group-hover/ytb:scale-105 transition')}
                                    <span class="text-xs font-bold text-slate-800 dark:text-gray-200 group-hover/ytb:text-emerald-500 transition">${cleanPName}</span>
                                    ${ytbTag}
                                    ${p.role && p.role !== 'Player' ? `<span class="text-[9px] text-slate-400 font-mono">(${p.role})</span>` : ''}
                                </div>
                            `;
                            }).join('');
                        })()}
                    </div>
                </div>
            `;
            safeCreateIcons();
        } else {
            yetToBatContainer.innerHTML = '';
        }
    }

    const bwlBody = document.getElementById('bowling-table-body');
    if (bwlBody) {
        if (!inn.bowling || inn.bowling.length === 0) {
            bwlBody.innerHTML = `<tr><td colspan="6" class="py-4 text-center text-slate-400 text-xs font-medium">No bowling records for this innings.</td></tr>`;
        } else {
            bwlBody.innerHTML = inn.bowling.map(bw => {
                const econ = (bw.economy && bw.economy !== '0.00' && bw.economy !== '0') ? bw.economy : computeEconomy(bw.overs, bw.runs);
                const isBwC = Boolean(bw.isCaptain || bw.captain || /\(c\)/i.test(bw.name));
                const cleanBwName = bw.name.replace(/\s*\([^\)]*\)/g, '').trim();
                const bwRoleTag = isBwC ? '<span class="text-[9.5px] font-mono font-black px-1 py-0.2 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none ml-1">(c)</span>' : '';

                return `
                    <tr class="hover:bg-slate-50 dark:hover:bg-dark-900/60 transition border-b border-slate-100 dark:border-gray-800/80">
                        <td class="py-1.5 px-2 text-left truncate font-bold text-xs sm:text-sm text-slate-900 dark:text-white" style="width: 44%;">
                            <div class="flex items-center gap-1.5 min-w-0">
                                <div onclick="openPlayerProfile('${bw.id || ''}', '${bw.name.replace(/'/g, "\\'")}')" 
                                     class="flex items-center gap-1 min-w-0 cursor-pointer hover:opacity-80 transition group/p" title="View Profile & Stats of ${bw.name}">
                                    ${renderPlayerAvatar(cleanBwName, bw.headshot, 'w-4 h-4 sm:w-5 sm:h-5 group-hover/p:ring-2 group-hover/p:ring-amber-400 shrink-0')}
                                    <span class="truncate text-slate-900 dark:text-white group-hover/p:text-[#00ff88] group-hover/p:underline text-[11px] sm:text-xs">${cleanBwName}</span>
                                    ${bwRoleTag}
                                </div>
                            </div>
                        </td>
                        <td class="py-1.5 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs text-slate-800 dark:text-gray-200" style="width: 11%;">${bw.overs}</td>
                        <td class="py-1.5 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs text-slate-700 dark:text-gray-300" style="width: 11%;">${bw.maidens || 0}</td>
                        <td class="py-1.5 px-1 text-right font-mono font-semibold text-[11px] sm:text-xs text-slate-700 dark:text-gray-300" style="width: 11%;">${bw.runs}</td>
                        <td class="py-1.5 px-1 text-right font-mono font-black text-xs sm:text-sm text-rose-600 dark:text-rose-400" style="width: 11%;">${bw.wickets}</td>
                        <td class="py-1.5 px-1 text-right font-mono font-black text-[11px] sm:text-xs text-slate-900 dark:text-white" style="width: 12%;">${econ}</td>
                    </tr>
                `;
            }).join('');
        }
    }

    // Render Fall of Wickets (FoW)
    const fowContainer = document.getElementById('fow-cards-container');
    if (fowContainer) {
        if (!inn.fow || inn.fow.length === 0) {
            fowContainer.innerHTML = `<div class="col-span-full text-center py-3 text-slate-400 text-xs">No wickets fallen yet in this innings.</div>`;
        } else {
            fowContainer.innerHTML = inn.fow.map(f => `
                <div onclick="openPlayerProfile('${f.playerId || ''}', '${f.player.replace(/'/g, "\\'")}')" 
                     class="bg-white dark:bg-dark-900/80 p-2.5 rounded-lg border border-slate-200 dark:border-gray-800 flex items-center justify-between text-xs hover:border-[#00ff88] transition cursor-pointer group/fow" title="View Profile & Stats of ${f.player}">
                    <div class="flex items-center space-x-2">
                        <span class="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-mono font-bold text-[10px] border border-rose-200 dark:border-rose-800">
                            ${f.wicket} Wkt
                        </span>
                        <div>
                            <div class="font-bold text-slate-800 dark:text-gray-200 truncate max-w-[140px] sm:max-w-[180px] group-hover/fow:text-[#00ff88] group-hover/fow:underline">${f.player}</div>
                            <div class="text-[10px] text-slate-500 font-mono">${f.overs ? `${f.overs} ov` : ''}</div>
                        </div>
                    </div>
                    <div class="font-mono font-bold text-slate-900 dark:text-white text-sm">
                        ${f.score || `${f.runs}/${f.wicketNumber}`}
                    </div>
                </div>
            `).join('');
        }
    }

    // Render Partnerships Breakdown
    const partContainer = document.getElementById('partnerships-cards-container');
    if (partContainer) {
        if (!inn.partnerships || inn.partnerships.length === 0) {
            partContainer.innerHTML = `<div class="col-span-full text-center py-3 text-slate-400 text-xs">No partnership data recorded.</div>`;
        } else {
            partContainer.innerHTML = inn.partnerships.map(p => {
                const isCurr = p.isCurrent;
                const borderCls = isCurr ? 'border-[#059669] bg-sky-50/40 dark:bg-sky-950/20' : 'border-slate-200 dark:border-gray-800 bg-white dark:bg-dark-900/70';
                const tagCls = isCurr ? 'bg-sky-100 dark:bg-sky-900/40 text-[#059669] dark:text-emerald-300 border-sky-200 dark:border-sky-800' : 'bg-slate-100 dark:bg-dark-800 text-slate-600 dark:text-gray-400 border-slate-200 dark:border-gray-700';

                let batterTxt = '';
                if (p.player1 && p.player2) {
                    const p1R = p.player1Runs ? ` (${p.player1Runs}${isCurr ? '*' : ''})` : '';
                    const p2R = p.player2Runs ? ` (${p.player2Runs}${isCurr ? '*' : ''})` : '';
                    batterTxt = `${p.player1}${p1R} & ${p.player2}${p2R}`;
                } else if (p.player1) {
                    batterTxt = `${p.player1}${p.player1Runs ? ` (${p.player1Runs})` : ''}`;
                }

                return `
                    <div class="${borderCls} p-3 rounded-lg border flex items-center justify-between text-xs transition">
                        <div class="space-y-1">
                            <div class="flex items-center space-x-2">
                                <span class="px-2 py-0.5 rounded font-mono font-bold text-[10px] uppercase border ${tagCls}">
                                    ${p.wicket} ${isCurr ? '• LIVE' : ''}
                                </span>
                                ${p.overs && p.overs !== 'Current' ? `<span class="text-[10px] text-slate-500 font-mono">(${p.overs} ov)</span>` : ''}
                            </div>
                            <div class="text-[11px] text-slate-700 dark:text-gray-300 font-medium">${batterTxt || p.summary || ''}</div>
                        </div>
                        <div class="text-right">
                            <div class="font-mono text-lg font-extrabold text-slate-900 dark:text-white">${p.runs}${isCurr ? '*' : ''}</div>
                            <div class="text-[9px] text-slate-400 font-mono">RUNS</div>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }
}

// -------------------------------------------------------------
// Analytics & Charts Tab
// -------------------------------------------------------------

function renderAnalyticsTab(data) {
    const analytics = data.analytics || {};

    const topBatElem = document.getElementById('top-batsmen-list');
    if (topBatElem) {
        const list = analytics.topBatsmen || [];
        if (list.length === 0) {
            topBatElem.innerHTML = `<p class="text-gray-500">No batsman stats available yet.</p>`;
        } else {
            topBatElem.innerHTML = list.slice(0, 5).map((b, idx) => `
                <div class="flex items-center justify-between bg-dark-800/80 p-2.5 rounded-lg border border-gray-800/60">
                    <div class="flex items-center space-x-2">
                        <span class="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-mono font-bold text-[10px]">${idx + 1}</span>
                        <div>
                            <div class="font-bold text-gray-200">${b.name}</div>
                            <div class="text-[10px] text-gray-500">${b.team} • SR: ${b.sr}</div>
                        </div>
                    </div>
                    <div class="text-right">
                        <div class="font-mono font-bold text-emerald-400 text-sm">${b.runs}</div>
                        <div class="text-[10px] text-gray-400">${b.balls} balls (${b.fours}x4, ${b.sixes}x6)</div>
                    </div>
                </div>
            `).join('');
        }
    }

    const topBwlElem = document.getElementById('top-bowlers-list');
    if (topBwlElem) {
        const list = analytics.topBowlers || [];
        if (list.length === 0) {
            topBwlElem.innerHTML = `<p class="text-gray-500">No bowler stats available yet.</p>`;
        } else {
            topBwlElem.innerHTML = list.slice(0, 5).map((bw, idx) => `
                <div class="flex items-center justify-between bg-dark-800/80 p-2.5 rounded-lg border border-gray-800/60">
                    <div class="flex items-center space-x-2">
                        <span class="w-5 h-5 rounded-full bg-teal-500/10 text-teal-400 flex items-center justify-center font-mono font-bold text-[10px]">${idx + 1}</span>
                        <div>
                            <div class="font-bold text-gray-200">${bw.name}</div>
                            <div class="text-[10px] text-gray-500">${bw.overs} ov • Econ: ${bw.economy}</div>
                        </div>
                    </div>
                    <div class="text-right">
                        <div class="font-mono font-bold text-teal-400 text-sm">${bw.wickets} Wkts</div>
                        <div class="text-[10px] text-gray-400">${bw.runs} Runs (${bw.maidens} M)</div>
                    </div>
                </div>
            `).join('');
        }
    }

    renderPartnershipsChart(analytics.partnerships, appState.activeInningsKey);
    renderRunShareChart(analytics.runsDistribution, appState.activeInningsKey);
}

function renderPartnershipsChart(partnershipsData, activeInnKey) {
    const ctx = document.getElementById('partnershipsChart');
    if (!ctx) return;

    if (appState.charts.partnerships) {
        appState.charts.partnerships.destroy();
    }

    const currentInnPartnerships = (partnershipsData || []).find(p => p.innings === activeInnKey);
    const pList = currentInnPartnerships ? currentInnPartnerships.partnerships : [];

    if (pList.length === 0) {
        appState.charts.partnerships = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: ['No Data'],
                datasets: [{ label: 'Runs', data: [0], backgroundColor: '#1f2937' }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } }
            }
        });
        return;
    }

    const labels = pList.map(p => `${p.wicket} Wkt`);
    const data = pList.map(p => p.runs);
    const tooltips = pList.map(p => p.pair);

    appState.charts.partnerships = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Partnership Runs',
                data: data,
                backgroundColor: 'rgba(16, 185, 129, 0.75)',
                borderColor: '#10b981',
                borderWidth: 1.5,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        afterLabel: (ctx) => `Pair: ${tooltips[ctx.dataIndex]}`
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { color: '#9ca3af', font: { size: 10 } }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#9ca3af', font: { size: 10 } }
                }
            }
        }
    });
}

function renderRunShareChart(runsDistData, activeInnKey) {
    const ctx = document.getElementById('runShareChart');
    if (!ctx) return;

    if (appState.charts.runShare) {
        appState.charts.runShare.destroy();
    }

    const currentDist = (runsDistData || []).find(d => d.innings === activeInnKey);
    const pList = currentDist ? currentDist.data : [];

    if (pList.length === 0) {
        appState.charts.runShare = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['No Data'],
                datasets: [{ data: [1], backgroundColor: ['#1f2937'] }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } }
            }
        });
        return;
    }

    const labels = pList.map(p => p.player);
    const data = pList.map(p => p.runs);
    const colors = [
        '#10b981', '#06b6d4', '#6366f1', '#f59e0b', 
        '#ec4899', '#8b5cf6', '#14b8a6', '#f97316'
    ];

    appState.charts.runShare = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: colors.slice(0, labels.length),
                borderWidth: 2,
                borderColor: '#111827'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: '#d1d5db', font: { size: 10 }, boxWidth: 10 }
                }
            }
        }
    });
}

// -------------------------------------------------------------
// Commentary & DRS Events Tab
// -------------------------------------------------------------

function renderCommentaryTab(data) {
    const container = document.getElementById('commentary-stream');
    if (!container) return;

    let list = data.commentary || [];

    if (appState.commFilter !== 'all') {
        list = list.filter(item => item.category === appState.commFilter);
    }

    if (list.length === 0) {
        container.innerHTML = `
            <div class="text-center py-8 text-gray-500 text-xs">
                <i data-lucide="message-circle" class="w-6 h-6 mx-auto mb-2 opacity-50"></i>
                <p>No timeline events recorded under this filter.</p>
            </div>
        `;
        safeCreateIcons();
        return;
    }

    container.innerHTML = list.map(item => {
        let badgeColor = 'bg-gray-800 text-gray-300';
        let icon = 'clock';

        if (item.category === 'review') {
            badgeColor = 'bg-amber-500/10 text-amber-400 border border-amber-500/20';
            icon = 'alert-triangle';
        } else if (item.category === 'milestone') {
            badgeColor = 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20';
            icon = 'award';
        } else if (item.category === 'break') {
            badgeColor = 'bg-blue-500/10 text-blue-400 border border-blue-500/20';
            icon = 'coffee';
        } else if (item.category === 'toss') {
            badgeColor = 'bg-purple-500/10 text-purple-400 border border-purple-500/20';
            icon = 'help-circle';
        }

        return `
            <div class="bg-white dark:bg-dark-900/80 p-3.5 rounded-lg border border-slate-200 dark:border-gray-800 flex items-start space-x-3 text-xs">
                <div class="p-2 rounded-lg ${badgeColor} shrink-0 mt-0.5">
                    <i data-lucide="${icon}" class="w-4 h-4"></i>
                </div>
                <div class="flex-1">
                    <div class="flex items-center justify-between mb-1">
                        <span class="font-bold uppercase tracking-wider text-[10px] text-slate-500 dark:text-gray-400">${item.type || item.category}</span>
                        ${item.day ? `<span class="text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-dark-800 text-slate-600 dark:text-gray-300 font-mono">Day ${item.day}</span>` : ''}
                    </div>
                    <p class="text-slate-800 dark:text-gray-200 leading-relaxed font-sans">${item.text}</p>
                </div>
            </div>
        `;
    }).join('');

    safeCreateIcons();
}

// -------------------------------------------------------------

// -------------------------------------------------------------

// -------------------------------------------------------------
// -------------------------------------------------------------
// 3D MOTION CHEERLEADER & FEMALE VOICE CELEBRATION ENGINE
// Real IPL Cricket Cheerleaders in 3D Motion with Female Commentary Voice & Crowd Cheering
// -------------------------------------------------------------

const CHEER_FALLBACK_BLUE_URI = "data:image/webp;base64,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";
const CHEER_FALLBACK_ORANGE_URI = "data:image/webp;base64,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";

window.__handleCheerImgError = function(imgEl, isRight) {
    const step = parseInt(imgEl.getAttribute('data-fb') || '0', 10);
    if (step === 0) {
        imgEl.setAttribute('data-fb', '1');
        imgEl.src = isRight ? '/images/cheerleader_ref_orange.webp?v=20.0.0' : '/images/cheerleader_ref_blue.webp?v=20.0.0';
    } else if (step === 1) {
        imgEl.setAttribute('data-fb', '2');
        imgEl.src = isRight ? '/static/images/cheerleader_dance_2.webp?v=20.0.0' : '/static/images/cheerleader_dance_1.webp?v=20.0.0';
    } else if (step === 2) {
        imgEl.setAttribute('data-fb', '3');
        imgEl.src = isRight ? CHEER_FALLBACK_ORANGE_URI : CHEER_FALLBACK_BLUE_URI;
    }
};

function getRealCheerleaderHtml(isRight = false, type = 'four') {
    const stageSideClass = isRight ? 'cheer-stage-right' : 'cheer-stage-left';
    const danceClass = isRight ? 'dance-3d-right' : 'dance-3d-left';
    const glowClass = type === 'wicket' 
        ? 'cheer-glow-wicket' 
        : (isRight ? 'cheer-glow-orange' : 'cheer-glow-blue');
    const primarySrc = isRight ? '/static/images/cheerleader_ref_orange.webp?v=20.0.0' : '/static/images/cheerleader_ref_blue.webp?v=20.0.0';

    return `
    <div class="tv-3d-cheerleader-stage ${stageSideClass}">
        <!-- 3D Cheerleader Body with Real Dance WebP & 3D Perspective Sway -->
        <div class="tv-3d-cheerleader-body ${danceClass}">
            <img 
                src="${primarySrc}" 
                data-fb="0"
                alt="3D Real Cricket Cheerleader Dancing" 
                class="tv-3d-cheer-img ${glowClass}" 
                onerror="window.__handleCheerImgError(this, ${isRight});"
            />
        </div>
        <!-- 3D Stadium Floor Platform with Pulsing LED Ring & Ground Shadow -->
        <div class="tv-3d-podium-platform ${type === 'wicket' ? 'podium-wicket' : ''}">
            <div class="tv-3d-podium-ring"></div>
            <div class="tv-3d-podium-shadow"></div>
        </div>
    </div>
    `;
}

function initConfettiParticles(type = 'four') {
    const canvas = document.getElementById('tv-confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const isSix = type === 'six' || type === true;
    const isWicket = type === 'wicket';

    const colors = isWicket
        ? ['#ef4444', '#f97316', '#fbbf24', '#ffffff', '#dc2626', '#b91c1c']
        : (isSix 
            ? ['#ec4899', '#f43f5e', '#a855f7', '#fbbf24', '#ffffff', '#38bdf8']
            : ['#00ff88', '#10b981', '#fde047', '#38bdf8', '#ffffff', '#f59e0b']);

    const particles = [];
    const particleCount = 100;

    for (let i = 0; i < particleCount; i++) {
        particles.push({
            x: Math.random() * canvas.width,
            y: Math.random() * (canvas.height * 0.3) - 20,
            w: Math.random() * 10 + 6,
            h: Math.random() * 6 + 4,
            color: colors[Math.floor(Math.random() * colors.length)],
            vx: (Math.random() - 0.5) * 4,
            vy: Math.random() * 3 + 2.5,
            rot: Math.random() * 360,
            rotSpeed: (Math.random() - 0.5) * 12,
            opacity: 1
        });
    }

    let startTime = Date.now();
    function renderConfetti() {
        if (!document.getElementById('tv-confetti-canvas')) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const elapsed = Date.now() - startTime;

        particles.forEach(p => {
            p.x += p.vx;
            p.y += p.vy;
            p.rot += p.rotSpeed;
            if (elapsed > 3500) {
                p.opacity = Math.max(0, p.opacity - 0.02);
            }

            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate((p.rot * Math.PI) / 180);
            ctx.globalAlpha = p.opacity;
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        });

        if (elapsed < 4500) {
            requestAnimationFrame(renderConfetti);
        }
    }

    renderConfetti();
}

// -------------------------------------------------------------
// TV MODE AUDIO ENGINE (Female Voice Commentary & Crowd Cheering)
// -------------------------------------------------------------
let tvSoundEnabled = localStorage.getItem('tvSoundEnabled') !== 'false';

window.toggleTvAudio = function() {
    tvSoundEnabled = !tvSoundEnabled;
    try {
        localStorage.setItem('tvSoundEnabled', tvSoundEnabled ? 'true' : 'false');
    } catch(e) {}

    // Unlock AudioContext on direct click
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
            if (!window._tvAudioCtx) window._tvAudioCtx = new AudioCtx();
            if (window._tvAudioCtx.state === 'suspended') window._tvAudioCtx.resume();
        }
    } catch(e) {}

    const btns = document.querySelectorAll('.tv-audio-toggle-btn');
    btns.forEach(btn => {
        if (tvSoundEnabled) {
            btn.innerHTML = '<span>🔊</span><span>VOICE: ON</span>';
            btn.className = 'tv-audio-toggle-btn px-2.5 py-1 rounded-lg font-mono text-[11px] font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs bg-amber-500/20 border border-amber-500/40 text-amber-300';
        } else {
            btn.innerHTML = '<span>🔇</span><span>VOICE: OFF</span>';
            btn.className = 'tv-audio-toggle-btn px-2.5 py-1 rounded-lg font-mono text-[11px] font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs bg-rose-500/20 border border-rose-500/40 text-rose-300';
        }
    });

    if (tvSoundEnabled) {
        speakFemaleVoice("Voice commentary enabled!");
    }
};

function speakFemaleVoice(text) {
    if (!tvSoundEnabled) return;
    if (!('speechSynthesis' in window)) return;
    try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const voices = window.speechSynthesis.getVoices() || [];

        // Select feminine English voice
        let selectedVoice = voices.find(v => {
            const n = (v.name || '').toLowerCase();
            const l = (v.lang || '').toLowerCase();
            const isFemale = n.includes('female') || n.includes('zira') || n.includes('samantha') || 
                             n.includes('victoria') || n.includes('karen') || n.includes('moira') || 
                             n.includes('susan') || n.includes('ava') || n.includes('google uk english female') ||
                             n.includes('google us english') || n.includes('catherine');
            return isFemale && (l.startsWith('en') || l.startsWith('hi'));
        });

        if (!selectedVoice) {
            selectedVoice = voices.find(v => (v.lang || '').toLowerCase().startsWith('en')) || voices[0];
        }

        if (selectedVoice) u.voice = selectedVoice;
        u.pitch = 1.35; // Bright energetic female pitch
        u.rate = 1.05;  // Confident commentary cadence
        u.volume = 1.0;

        window.speechSynthesis.speak(u);
    } catch(e) {
        console.warn("Speech synthesis error:", e);
    }
}

if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = () => {
        try { window.speechSynthesis.getVoices(); } catch(e) {}
    };
}

function playStadiumCrowdSound(type = 'four') {
    if (!tvSoundEnabled) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!window._tvAudioCtx) {
            window._tvAudioCtx = new AudioCtx();
        }
        const ctx = window._tvAudioCtx;
        if (ctx.state === 'suspended') {
            ctx.resume();
        }

        const now = ctx.currentTime;
        const isSix = type === 'six';
        const isWicket = type === 'wicket';
        const duration = isSix ? 3.4 : (isWicket ? 3.2 : 2.5);

        // 1. Procedural Stadium Crowd Roar (Pink Noise + Resonant Filters)
        const bufferSize = Math.floor(ctx.sampleRate * duration);
        const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.12;
            b6 = white * 0.115926;
        }

        const noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(isSix ? 1100 : (isWicket ? 850 : 950), now);
        filter.Q.setValueAtTime(isSix ? 1.4 : 1.2, now);

        const crowdGain = ctx.createGain();
        crowdGain.gain.setValueAtTime(0.001, now);
        crowdGain.gain.linearRampToValueAtTime(isSix ? 0.85 : (isWicket ? 0.8 : 0.65), now + 0.15);
        crowdGain.gain.setValueAtTime(isSix ? 0.75 : (isWicket ? 0.7 : 0.55), now + (duration * 0.6));
        crowdGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        noiseSrc.connect(filter);
        filter.connect(crowdGain);
        crowdGain.connect(ctx.destination);
        noiseSrc.start(now);
        noiseSrc.stop(now + duration);

        // 2. Sound Effects
        if (isWicket) {
            // Timber Stump Strike (wood-crack impact)
            const osc = ctx.createOscillator();
            const strikeGain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(340, now);
            osc.frequency.exponentialRampToValueAtTime(65, now + 0.2);
            strikeGain.gain.setValueAtTime(0.9, now);
            strikeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            osc.connect(strikeGain);
            strikeGain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.25);
        } else {
            // Stadium Brass Horn Fanfare
            const notes = isSix 
                ? [{ f: 587.33, t: 0, d: 0.18 }, { f: 739.99, t: 0.18, d: 0.18 }, { f: 880.0, t: 0.36, d: 0.2 }, { f: 1174.66, t: 0.56, d: 0.75 }]
                : [{ f: 523.25, t: 0, d: 0.16 }, { f: 659.25, t: 0.16, d: 0.16 }, { f: 783.99, t: 0.32, d: 0.55 }];

            notes.forEach(n => {
                const hornOsc = ctx.createOscillator();
                const hornGain = ctx.createGain();
                hornOsc.type = 'sawtooth';
                hornOsc.frequency.setValueAtTime(n.f, now + n.t);
                hornGain.gain.setValueAtTime(0.001, now + n.t);
                hornGain.gain.linearRampToValueAtTime(0.22, now + n.t + 0.03);
                hornGain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);

                const hornFilter = ctx.createBiquadFilter();
                hornFilter.type = 'lowpass';
                hornFilter.frequency.value = 2200;

                hornOsc.connect(hornFilter);
                hornFilter.connect(hornGain);
                hornGain.connect(ctx.destination);
                hornOsc.start(now + n.t);
                hornOsc.stop(now + n.t + n.d + 0.05);
            });
        }
    } catch(e) {
        console.warn("Crowd sound synthesis error:", e);
    }
}

function playTvEventAudio(type = 'four') {
    // 1. Play procedural crowd roar & SFX
    playStadiumCrowdSound(type);

    // 2. Female voice announcement over crowd sound
    let phrase = '';
    if (type === 'four') {
        const list = ["Boundary! Four runs!", "Four! Glorious boundary!", "Boundary! Cracked away to the fence!"];
        phrase = list[Math.floor(Math.random() * list.length)];
    } else if (type === 'six') {
        const list = ["Six! Massive six!", "Six! That's out of the park!", "Maximum six! What a huge hit!"];
        phrase = list[Math.floor(Math.random() * list.length)];
    } else if (type === 'wicket') {
        const list = ["Out! It's a wicket!", "Wicket down! Big breakthrough!", "Out! Clean bowled! Timber!"];
        phrase = list[Math.floor(Math.random() * list.length)];
    }

    setTimeout(() => {
        speakFemaleVoice(phrase);
    }, 120);
}

window.triggerCheerleaderCelebration = function(type = 'four') {
    let existing = document.getElementById('tv-cheerleader-overlay');
    if (existing) existing.remove();

    const isSix = type === 'six';
    const titleText = isSix ? 'MAXIMUM SIX! 💥' : 'FOUR! ⚡';
    const subText = isSix ? 'MASSIVE MONSTER HIT OUT OF THE PARK!' : 'SUPERB BOUNDARY CRACKED TO THE FENCE!';
    const bannerClass = isSix ? 'banner-six' : 'banner-four';
    const titleColor = isSix ? 'text-amber-300' : 'text-[#00ff88]';

    const overlayHtml = `
        <div id="tv-cheerleader-overlay" class="tv-cheer-overlay active" onclick="this.classList.remove('active'); setTimeout(() => this.remove(), 300);">
            <canvas id="tv-confetti-canvas" class="absolute inset-0 w-full h-full pointer-events-none" style="z-index: 15;"></canvas>
            
            <div class="tv-spotlight tv-spotlight-left"></div>
            <div class="tv-spotlight tv-spotlight-right"></div>

            <div class="tv-cheer-stage" onclick="event.stopPropagation();">
                <!-- Left 3D Cheerleader -->
                ${getRealCheerleaderHtml(false, type)}

                <!-- Center Banner -->
                <div class="tv-cheer-banner ${bannerClass}">
                    <div class="flex items-center justify-center gap-2 mb-2">
                        <span class="text-[10px] sm:text-xs font-mono font-black uppercase tracking-widest text-emerald-300 bg-black/40 px-3 py-1 rounded-full border border-emerald-500/30">
                            🏏 SPORTS DYNASTY 3D CHEER CELEBRATION
                        </span>
                    </div>
                    <h2 class="tv-cheer-title ${titleColor}">${titleText}</h2>
                    <p class="text-xs sm:text-sm font-mono font-bold text-slate-200 mt-2 tracking-wide">${subText}</p>
                    
                    <div class="mt-4 flex items-center justify-center gap-3">
                        <button onclick="document.getElementById('tv-cheerleader-overlay').remove();" class="text-slate-300 hover:text-white text-xs font-mono font-bold px-3 py-1.5 rounded-lg bg-black/60 border border-white/20 transition-all cursor-pointer">
                            ✕ Close
                        </button>
                    </div>
                </div>

                <!-- Right 3D Cheerleader -->
                ${getRealCheerleaderHtml(true, type)}
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', overlayHtml);
    initConfettiParticles(type);
    playTvEventAudio(type);

    if (window._cheerTimer) clearTimeout(window._cheerTimer);
    window._cheerTimer = setTimeout(() => {
        const el = document.getElementById('tv-cheerleader-overlay');
        if (el) {
            el.classList.remove('active');
            setTimeout(() => el.remove(), 300);
        }
    }, 4500);
};

window.triggerWicketCelebration = function() {
    let existing = document.getElementById('tv-cheerleader-overlay');
    if (existing) existing.remove();

    const overlayHtml = `
        <div id="tv-cheerleader-overlay" class="tv-cheer-overlay active" onclick="this.classList.remove('active'); setTimeout(() => this.remove(), 300);">
            <canvas id="tv-confetti-canvas" class="absolute inset-0 w-full h-full pointer-events-none" style="z-index: 15;"></canvas>
            
            <div class="tv-spotlight tv-spotlight-left" style="background: radial-gradient(ellipse at top, rgba(239, 68, 68, 0.45) 0%, transparent 80%);"></div>
            <div class="tv-spotlight tv-spotlight-right" style="background: radial-gradient(ellipse at top, rgba(249, 115, 22, 0.45) 0%, transparent 80%);"></div>

            <div class="tv-cheer-stage" onclick="event.stopPropagation();">
                <!-- Left 3D Cheerleader Dancing on Wicket -->
                ${getRealCheerleaderHtml(false, 'wicket')}

                <!-- Center Dismissal Banner -->
                <div class="tv-cheer-banner banner-wicket">
                    <div class="flex items-center justify-center gap-2 mb-2">
                        <span class="text-[10px] sm:text-xs font-mono font-black uppercase tracking-widest text-rose-300 bg-black/50 px-3 py-1 rounded-full border border-rose-500/40">
                            ⚡ BIG BREAKTHROUGH • DISMISSAL
                        </span>
                    </div>
                    <div class="my-3 flex items-center justify-center gap-2 text-4xl animate-bounce">
                        <span>🏏</span><span>💥</span><span>🎯</span>
                    </div>
                    <h2 class="tv-cheer-title text-rose-400" style="text-shadow: 0 0 25px #ef4444;">WICKET DOWN!</h2>
                    <p class="text-xs sm:text-sm font-mono font-bold text-slate-200 mt-2 tracking-wide">WHAT A MASSIVE BREAKTHROUGH! TIMBER STRUCK!</p>
                    
                    <div class="mt-4 flex items-center justify-center gap-3">
                        <button onclick="document.getElementById('tv-cheerleader-overlay').remove();" class="text-slate-300 hover:text-white text-xs font-mono font-bold px-3 py-1.5 rounded-lg bg-black/60 border border-white/20 transition-all cursor-pointer">
                            ✕ Close
                        </button>
                    </div>
                </div>

                <!-- Right 3D Cheerleader Dancing on Wicket -->
                ${getRealCheerleaderHtml(true, 'wicket')}
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML('beforeend', overlayHtml);
    initConfettiParticles('wicket');
    playTvEventAudio('wicket');

    if (window._cheerTimer) clearTimeout(window._cheerTimer);
    window._cheerTimer = setTimeout(() => {
        const el = document.getElementById('tv-cheerleader-overlay');
        if (el) {
            el.classList.remove('active');
            setTimeout(() => el.remove(), 300);
        }
    }, 4500);
};

// -------------------------------------------------------------
// OVER-END SCORE & WICKETS VOICE COMMENTARY ENGINE
// Announces score, wickets, and over completion in female broadcast voice
// -------------------------------------------------------------

function getRunningInningsScoreDetails(data) {
    if (!data) return null;
    let teamName = '';
    let runs = null;
    let wickets = null;
    let overs = null;
    let rawScore = '';

    // 1. Check data.innings
    let activeInn = null;
    if (data.innings && Object.keys(data.innings).length > 0) {
        const innKeys = Object.keys(data.innings).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
        activeInn = data.innings[innKeys[innKeys.length - 1]];
    }

    // 2. Check competitors
    let battingComp = null;
    if (data.competitors && data.competitors.length >= 2) {
        const c1 = data.competitors[0];
        const c2 = data.competitors[1];
        if (isTeamCurrentlyBatting(c1, data)) {
            battingComp = c1;
        } else if (isTeamCurrentlyBatting(c2, data)) {
            battingComp = c2;
        } else if (activeInn && activeInn.teamName) {
            battingComp = matchTeamNameOrAbbr(c1.name, c1.abbr, activeInn.teamName) ? c1 : c2;
        }
    }

    if (battingComp) {
        teamName = battingComp.name || '';
        rawScore = battingComp.score || '';
    }
    if (!teamName && activeInn && activeInn.teamName) {
        teamName = activeInn.teamName;
    }
    if (!teamName && data.currentInnings && data.currentInnings.teamName) {
        teamName = data.currentInnings.teamName;
    }

    // 3. Parse runs, wickets, overs
    const scoreToParse = rawScore || (activeInn ? (activeInn.total || activeInn.runs || '') : '');
    const scoreMatch = String(scoreToParse).match(/^(\d+)[\/\-](\d+)/);
    if (scoreMatch) {
        runs = parseInt(scoreMatch[1], 10);
        wickets = parseInt(scoreMatch[2], 10);
    } else {
        const singleMatch = String(scoreToParse).match(/^(\d+)/);
        if (singleMatch) runs = parseInt(singleMatch[1], 10);
    }

    const ovMatch = String(scoreToParse).match(/\((\d+(?:\.\d+)?)\s*ov/i);
    if (ovMatch) {
        overs = parseFloat(ovMatch[1]);
    } else if (activeInn && activeInn.overs) {
        overs = parseFloat(activeInn.overs);
    }

    if (activeInn) {
        if (runs === null && activeInn.runs) runs = parseInt(activeInn.runs, 10);
        if (wickets === null && activeInn.wickets) wickets = parseInt(activeInn.wickets, 10);
        if (overs === null && activeInn.overs) overs = parseFloat(activeInn.overs);
    }

    return {
        teamName: teamName || 'Batting team',
        runs: runs !== null ? runs : 0,
        wickets: wickets !== null ? wickets : 0,
        overs: overs !== null ? overs : 0,
        rawScore: scoreToParse
    };
}

function showOverScoreToast(phrase) {
    let existing = document.getElementById('tv-overscore-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.id = 'tv-overscore-toast';
    toast.className = 'fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-slate-900/95 border border-sky-500/60 shadow-2xl text-sky-300 font-mono text-xs sm:text-sm font-bold flex items-center gap-2 pointer-events-none transition-all duration-300';
    toast.innerHTML = `<span>🎙️</span><span>${phrase}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => {
        if (toast && toast.parentNode) toast.remove();
    }, 4500);
}

window.announceOverSummary = function(data, explicitOverNum, isManualTest = false) {
    if (!tvSoundEnabled && !isManualTest) return;
    const matchData = data || appState.currentMatchData;
    if (!matchData) return;

    const details = getRunningInningsScoreDetails(matchData);
    if (!details) return;

    const ovNum = explicitOverNum !== undefined ? explicitOverNum : Math.max(1, Math.floor(details.overs || 1));
    const team = details.teamName;
    const runs = details.runs;
    const wkts = details.wickets;

    let wktPhrase = '';
    if (wkts === 0) {
        wktPhrase = 'for no loss';
    } else if (wkts === 1) {
        wktPhrase = 'for 1';
    } else {
        wktPhrase = `for ${wkts}`;
    }

    // Natural TV broadcast commentary e.g. "End of over 8. India are 65 for 2."
    const phrase = `End of over ${ovNum}. ${team} are ${runs} ${wktPhrase}.`;

    speakFemaleVoice(phrase);
    showOverScoreToast(phrase);
};

// TV STREAM OVERLAY MODE (Broadcast Studio Graphics)
// -------------------------------------------------------------

function toggleTvFullscreen() {
    const el = document.getElementById('tv-stream-mode-container');
    if (!el) return;
    el.classList.toggle('tv-stream-fullscreen');
    const isFs = el.classList.contains('tv-stream-fullscreen');
    if (isFs && el.requestFullscreen && !document.fullscreenElement) {
        el.requestFullscreen().catch(() => {});
    } else if (!isFs && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
    }
    const btn = document.getElementById('tv-fs-btn-text');
    if (btn) btn.textContent = isFs ? 'Exit Fullscreen' : 'OBS 1080p Mode';
    safeCreateIcons();
}

function getTvBallBadge(raw) {
    if (!raw) return '';
    const b = String(raw).trim();
    if (b === '|') {
        return '<span class="h-6 w-[2px] bg-emerald-500/40 rounded-full mx-1.5 shrink-0 self-center"></span>';
    }
    let cls = 'tv-ball-0';
    const bUpper = b.toUpperCase();
    if (b === '1') cls = 'tv-ball-1';
    else if (b === '2') cls = 'tv-ball-2';
    else if (b === '3') cls = 'tv-ball-3';
    else if (b === '4') cls = 'tv-ball-4';
    else if (b === '6') cls = 'tv-ball-6';
    else if (bUpper === 'W' || (b.toLowerCase().includes('w') && !b.toLowerCase().includes('wd'))) cls = 'tv-ball-w';
    else if (b.toLowerCase().includes('wd') || b.toLowerCase().includes('nb')) cls = 'tv-ball-extra';
    else if (b === '.' || b === '•' || b === '0') cls = 'tv-ball-0';

    return `<span class="tv-ball-pill ${cls}">${b}</span>`;
}

function renderTvStreamTab(data) {
    const container = document.getElementById('tv-stream-mode-container');
    if (!container) return;
    if (!data) {
        container.innerHTML = `
            <div class="text-center py-12 text-slate-400 text-xs">
                <i data-lucide="tv" class="w-10 h-10 mx-auto mb-2 text-rose-500 opacity-60 animate-pulse"></i>
                <p class="font-bold">Select any live match above to activate TV Stream Mode.</p>
            </div>
        `;
        safeCreateIcons();
        return;
    }

    try {
        let competitors = data.competitors;
        if (!competitors || competitors.length === 0) {
            const matchObj = (appState.matches || []).find(m => String(m.id) === String(data.matchId || data.id || appState.selectedEventId));
            if (matchObj && matchObj.competitors && matchObj.competitors.length > 0) {
                competitors = matchObj.competitors;
            }
        }

        const c1 = (competitors && competitors[0]) ? competitors[0] : { name: 'Team 1', score: '' };
        const c2 = (competitors && competitors[1]) ? competitors[1] : { name: 'Team 2', score: '' };
        const c1Name = String(c1.name || 'Team 1');
        const c2Name = String(c2.name || 'Team 2');
        const c1Abbr = String(c1.abbr || 'TM1');
        const c2Abbr = String(c2.abbr || 'TM2');

        let c1Score = cleanScoreString(c1.score || '');
        if (c1Score === '-') c1Score = '';
        let c2Score = cleanScoreString(c2.score || '');
        if (c2Score === '-') c2Score = '';
        if (!c1Score && data.innings) {
            c1Score = resolveTeamScoreFromInnings(c1, data.innings) || c1Score;
            c1Score = cleanScoreString(c1Score);
            if (c1Score === '-') c1Score = '';
        }
        if (!c2Score && data.innings) {
            c2Score = resolveTeamScoreFromInnings(c2, data.innings) || c2Score;
            c2Score = cleanScoreString(c2Score);
            if (c2Score === '-') c2Score = '';
        }

        const isLive = data.state ? (data.state.toLowerCase() === 'in' || data.state.toLowerCase() === 'live') : false;
        const isCompleted = data.state ? (data.state.toLowerCase() === 'post' || data.state.toLowerCase() === 'final' || data.state.toLowerCase() === 'completed') : false;
        const statusDetail = String(data.statusDetail || 'LIVE');

        const c1IsBatting = isTeamCurrentlyBatting(c1, data);
        const c2IsBatting = !c1IsBatting ? isTeamCurrentlyBatting(c2, data) : false;

        // Active innings protection:
        // In 1st Innings of a live match, the fielding team has Yet to Bat and MUST NEVER show overs
        if (isLive) {
            const isFirstInningsActive = Boolean(
                (data.currentInnings && String(data.currentInnings.inningsNumber) === '1') ||
                (data.innings && Object.keys(data.innings).length <= 1 && c1IsBatting) ||
                (statusDetail && /1st\s*inn/i.test(statusDetail) && c1IsBatting)
            );
            if (isFirstInningsActive) {
                if (c1IsBatting && !c2IsBatting) {
                    c2Score = '';
                } else if (c2IsBatting && !c1IsBatting) {
                    c1Score = '';
                }
            }
        }

        const crease = data.liveCrease || {};
        let currentCRR = String(data.crr || (crease ? crease.crr : '') || '');
        if (!currentCRR) {
            currentCRR = computeCRRFromScore(c2Score) || computeCRRFromScore(c1Score) || '0.00';
        }

        // Required Run Rate & Target for Limited Overs Chase
        const chaseTvInfo = extractOrComputeChaseEquation(data, c1Score, c2Score, c1, c2);
        const liveRRR = (chaseTvInfo && chaseTvInfo.rrr !== '-') ? chaseTvInfo.rrr : '';
        const targetVal = chaseTvInfo ? chaseTvInfo.target : 0;
        const runsNeeded = chaseTvInfo ? chaseTvInfo.runsNeeded : 0;
        const ballsLeft = chaseTvInfo ? chaseTvInfo.ballsLeft : 0;
        const isTestMatch = Boolean(
            data.isTestMatch || 
            (data.currentInnings && data.currentInnings.isTestMatch) || 
            (data.description && /test|4-day|5-day/i.test(data.description))
        );

        // Projected Score
        let projectedScore = '-';
        if (!isTestMatch && isLive) {
            const crrNum = parseFloat(currentCRR) || 0;
            if (crrNum > 0) {
                const maxO = (c1Score.includes('/50') || (data.description && /odi|50/i.test(data.description))) ? 50 : 20;
                projectedScore = Math.round(crrNum * maxO);
            }
        }

        // Partnership & Last Wicket
        let fowList = crease.fowList || [];
        if (fowList.length === 0 && data.innings) {
            const innKeys = Object.keys(data.innings);
            if (innKeys.length > 0) {
                const activeInn = data.innings[innKeys[innKeys.length - 1]];
                if (activeInn && Array.isArray(activeInn.fow)) fowList = activeInn.fow;
            }
        }
        const lastWkt = (fowList && fowList.length > 0) ? fowList[fowList.length - 1] : null;
        let lastWktStr = 'None';
        if (lastWkt) {
            const lwName = lastWkt.player || lastWkt.name || 'Batter';
            const lwScore = lastWkt.score || lastWkt.runs || '';
            const lwOv = lastWkt.overs ? ` (${lastWkt.overs} ov)` : '';
            lastWktStr = `${lwName} ${lwScore}${lwOv}`.trim();
        }

        const rawPship = crease.partnership || (crease.currentPartnership ? `${crease.currentPartnership.runs} runs (${crease.currentPartnership.balls || 0}b)` : '');
        const pshipStr = rawPship ? String(rawPship).replace(/\s*-\s*[A-Za-z].*$/, '').trim() : 'Unbroken';

        // Extras breakdown
        let extrasStr = '0';
        if (data.innings) {
            const innKeys = Object.keys(data.innings);
            if (innKeys.length > 0) {
                const activeInn = data.innings[innKeys[innKeys.length - 1]];
                if (activeInn && activeInn.extras) extrasStr = String(activeInn.extras);
            }
        }

        // Win Probability
        let winProbHtml = '';
        const wp = data.winProbability;
        if (wp && (wp.team1 || wp.team2)) {
            const p1 = typeof wp.team1?.probability === 'number' ? wp.team1.probability : (typeof wp.team1?.percentage === 'number' ? wp.team1.percentage : 50);
            const p2 = typeof wp.team2?.probability === 'number' ? wp.team2.probability : (typeof wp.team2?.percentage === 'number' ? wp.team2.percentage : 50);
            const t1Name = wp.team1?.shortName || wp.team1?.name || c1Abbr;
            const t2Name = wp.team2?.shortName || wp.team2?.name || c2Abbr;
            winProbHtml = `
                <div class="flex items-center gap-3 w-full max-w-md sm:max-w-lg">
                    <span class="text-xs sm:text-sm font-black text-emerald-200 uppercase tracking-wide">${t1Name} ${p1}%</span>
                    <div class="flex-1 h-3 rounded-full overflow-hidden bg-slate-900 flex border border-emerald-500/40 shadow-inner">
                        <div class="bg-gradient-to-r from-emerald-500 to-[#00ff88]" style="width: ${p1}%;"></div>
                        <div class="bg-gradient-to-r from-indigo-500 to-sky-400" style="width: ${p2}%;"></div>
                    </div>
                    <span class="text-xs sm:text-sm font-black text-sky-200 uppercase tracking-wide">${p2}% ${t2Name}</span>
                </div>
            `;
        }

        // Helper: Split score like "40/1 (4/20 ov)" into giant broadcast score & yellow overs label
        function splitBroadcastScore(rawScore) {
            const s = String(rawScore || '').trim();
            if (!s || /^yet\s*to\s*bat$/i.test(s) || s === '-') {
                return { main: 'YET TO BAT', overs: '', hasScore: false };
            }
            const m = s.match(/^(.*?)\s*\(([^)]*ov[^)]*)\)\s*$/i);
            if (m) {
                const mainPart = m[1].trim();
                const ovPart = m[2].replace(/\s*ov(?:ers?)?$/i, '').trim();
                return {
                    main: mainPart,
                    overs: `${ovPart.toUpperCase()} OVERS`,
                    hasScore: true
                };
            }
            return { main: s, overs: '', hasScore: true };
        }

        const c1Split = splitBroadcastScore(c1Score);
        const c2Split = splitBroadcastScore(c2Score);

        // Center Box Status Text
        let centerBoxTop = isLive ? 'LIVE' : (isCompleted ? 'RESULT' : 'MATCH');
        let centerBoxMain = 'OVER';
        if (isCompleted) {
            centerBoxMain = 'FINAL';
        } else if (isLive) {
            if (chaseTvInfo && chaseTvInfo.isChase) {
                centerBoxTop = '2ND INN';
                centerBoxMain = targetVal ? `TGT ${targetVal}` : 'CHASE';
            } else if (c1IsBatting) {
                centerBoxTop = '1ST INN';
                centerBoxMain = `${c1Abbr} BAT`;
            } else if (c2IsBatting) {
                centerBoxTop = '2ND INN';
                centerBoxMain = `${c2Abbr} BAT`;
            }
        }

        // Right-side Headline Equation in Purple Telemetry Bar
        let headlineEquation = '';
        if (isLive && chaseTvInfo && chaseTvInfo.isChase && chaseTvInfo.runsNeeded > 0) {
            headlineEquation = `${escapeQuotes(chaseTvInfo.chasingTeam)} NEED <span class="text-[#fde047]">${chaseTvInfo.runsNeeded}</span> RUNS IN <span class="text-[#fde047]">${chaseTvInfo.ballsLeft}</span> BALLS`;
        } else if (isLive && (c1IsBatting || c2IsBatting)) {
            const activeAb = c1IsBatting ? c1Abbr : c2Abbr;
            headlineEquation = `${activeAb} BATTING ${projectedScore !== '-' ? `• PR. SCORE <span class="text-[#fde047]">${projectedScore}</span>` : ''}`;
        } else {
            headlineEquation = escapeQuotes(data.leadSummary || data.statusDetail || 'LIVE CRICKET BROADCAST');
        }

        // Batters on Crease (Reference Giant Card Style)
        const batters = crease.batters || [];
        const bw = crease.activeBowler || crease.bowler || (crease.bowlers && crease.bowlers[0]);
        const matchKey = `${data.leagueId}_${data.matchId}`;
        const strikerIndex = typeof resolveActiveStriker === 'function' ? resolveActiveStriker(matchKey, batters, data) : 0;

        let battersCardsHtml = '';
        if (batters.length === 0) {
            battersCardsHtml = `
                <div class="col-span-1 lg:col-span-2 tv-player-card p-5 flex items-center justify-center text-slate-200 text-base sm:text-lg font-bold italic">
                    <span>Innings break / Pre-match interval (Batters will appear when play resumes)</span>
                </div>
            `;
        } else {
            battersCardsHtml = batters.slice(0, 2).map((b, idx) => {
                const isFacing = (idx === strikerIndex);
                const sr = (b.strikeRate && b.strikeRate !== '0.00' && b.strikeRate !== 0) ? b.strikeRate : computeStrikeRate(b.runs, b.balls);
                const cleanBName = b.name.replace(/\s*\([^\)]*\)/g, '').trim().toUpperCase();
                const photoUrl = b.headshot || 'https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';

                return `
                    <div class="tv-player-card flex flex-col justify-between ${isFacing ? 'strike-active' : ''} relative overflow-hidden">
                        <!-- Top Role Pill -->
                        <div class="flex items-center justify-between px-3 pt-2.5">
                            ${isFacing ? `
                                <span class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black uppercase tracking-wider text-slate-950 bg-[#00ff88] px-2.5 py-0.5 rounded shadow-[0_0_12px_rgba(0,255,136,0.5)]">
                                    ⚡ ON STRIKE
                                </span>
                            ` : '<span></span>'}
                            <span class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black uppercase tracking-wider bg-slate-950/90 text-emerald-300 px-3 py-0.5 rounded border border-emerald-500/40 shadow">
                                BATSMAN 🏏
                            </span>
                        </div>

                        <!-- Main Portrait + Name + Giant Score -->
                        <div class="flex items-center gap-3.5 px-3.5 py-2.5">
                            <div class="relative shrink-0">
                                <div class="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden ${isFacing ? 'ring-3 ring-[#00ff88] shadow-[0_0_20px_rgba(0,255,136,0.55)]' : 'ring-2 ring-emerald-500/40'} bg-slate-900 flex items-center justify-center">
                                    <img src="${photoUrl}" alt="${cleanBName}" class="w-full h-full object-cover object-top" onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';">
                                </div>
                            </div>
                            <div class="min-w-0 flex-1">
                                <h4 class="font-black text-lg sm:text-xl lg:text-2xl text-white uppercase truncate tracking-tight leading-tight drop-shadow">${cleanBName}</h4>
                                <div class="flex items-baseline gap-2 mt-1">
                                    <span class="text-4xl sm:text-5xl font-black ${isFacing ? 'text-[#00ff88] drop-shadow-[0_0_14px_rgba(0,255,136,0.5)]' : 'text-white'} leading-none">${b.runs}</span>
                                    <span class="text-xl sm:text-3xl font-black text-slate-300 leading-none">(${b.balls})</span>
                                    ${isFacing ? '<span class="text-xl sm:text-2xl ml-1 drop-shadow">🏏</span>' : ''}
                                </div>
                            </div>
                        </div>

                        <!-- High-Contrast Dark Emerald Stat Strip -->
                        <div class="tv-pro-stat-strip px-3 py-1.5 flex items-center justify-around text-sm sm:text-base lg:text-lg font-black uppercase tracking-tight">
                            <span>4S: <span class="text-[#00ff88]">${b.fours || 0}</span></span>
                            <span class="text-emerald-700">|</span>
                            <span>6S: <span class="text-amber-300">${b.sixes || 0}</span></span>
                            <span class="text-emerald-700">|</span>
                            <span>SR: <span class="text-white">${sr}</span></span>
                        </div>
                    </div>
                `;
            }).join('');
        }

        // Active Bowler Card (Sports Dynasty Amber-Obsidian Style)
        let bowlerCardHtml = '';
        if (!bw) {
            bowlerCardHtml = `
                <div class="tv-player-card bowler-active p-5 flex items-center justify-center text-slate-200 text-base sm:text-lg font-bold italic">
                    <span>No active bowler registered currently.</span>
                </div>
            `;
        } else {
            const cleanBwName = bw.name.replace(/\s*\([^\)]*\)/g, '').trim().toUpperCase();
            const bwPhotoUrl = bw.headshot || 'https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';
            const econ = (bw.economy && bw.economy !== '0.00' && bw.economy !== '0') ? bw.economy : computeEconomy(bw.overs, bw.runs);

            bowlerCardHtml = `
                <div class="tv-player-card bowler-active flex flex-col justify-between relative overflow-hidden">
                    <!-- Top Role Pill -->
                    <div class="flex items-center justify-between px-3 pt-2.5">
                        <span class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black uppercase tracking-wider text-slate-950 bg-amber-400 px-2.5 py-0.5 rounded shadow">
                            🔴 BOWLING
                        </span>
                        <span class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-black uppercase tracking-wider bg-slate-950/90 text-amber-300 px-3 py-0.5 rounded border border-amber-500/45 shadow">
                            BOWLER ⚾
                        </span>
                    </div>

                    <!-- Main Portrait + Name + Giant Figures -->
                    <div class="flex items-center gap-3.5 px-3.5 py-2.5">
                        <div class="relative shrink-0">
                            <div class="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden ring-3 ring-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.5)] bg-slate-900 flex items-center justify-center">
                                <img src="${bwPhotoUrl}" alt="${cleanBwName}" class="w-full h-full object-cover object-top" onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';">
                            </div>
                        </div>
                        <div class="min-w-0 flex-1">
                            <h4 class="font-black text-lg sm:text-xl lg:text-2xl text-white uppercase truncate tracking-tight leading-tight drop-shadow">${cleanBwName}</h4>
                            <div class="flex items-baseline gap-2 mt-1">
                                <span class="text-4xl sm:text-5xl font-black text-amber-400 drop-shadow-[0_0_14px_rgba(245,158,11,0.5)] leading-none">${bw.wickets}-${bw.runs}</span>
                                <span class="text-xl sm:text-3xl font-black text-amber-100 leading-none">(${bw.overs})</span>
                            </div>
                        </div>
                    </div>

                    <!-- High-Contrast Dark Amber Stat Strip -->
                    <div class="tv-pro-stat-strip px-3 py-1.5 flex items-center justify-around text-sm sm:text-base lg:text-lg font-black uppercase tracking-tight">
                        <span>ECON: <span class="text-amber-300">${econ}</span></span>
                        <span class="text-amber-800">|</span>
                        <span>M: <span class="text-white">${bw.maidens || 0}</span></span>
                        <span class="text-amber-800">|</span>
                        <span>WKT: <span class="text-rose-400">${bw.wickets}</span></span>
                    </div>
                </div>
            `;
        }

        // Over-by-Over Recent Deliveries Strip with Over Labels & Green Over Totals ("Over 4 ... = 14")
        const recentBallsElements = [];
        const recentOvers = crease.recentOvers || data.recentOvers || [];
        if (recentOvers && recentOvers.length > 0) {
            recentOvers.slice(-3).forEach((o, oIdx) => {
                if (oIdx > 0) {
                    recentBallsElements.push('<span class="h-8 w-[2px] bg-white/35 rounded-full mx-2 shrink-0 self-center"></span>');
                }
                if (o.overNumber !== undefined && o.overNumber !== null) {
                    recentBallsElements.push(`<span class="text-sm sm:text-base font-black text-white uppercase tracking-tight shrink-0 mr-1">Over ${o.overNumber}</span>`);
                }
                (o.balls || []).forEach(ball => {
                    recentBallsElements.push(getTvBallBadge(ball.symbol || ball.text || ball.shortText));
                });
                if (o.totalRuns !== undefined && o.totalRuns !== null) {
                    recentBallsElements.push(`<span class="tv-over-total-pill ml-1" title="Over ${o.overNumber || ''} Total Runs">= ${o.totalRuns}</span>`);
                }
            });
        } else {
            const recentBalls = crease.recentDeliveries || [];
            if (recentBalls.length > 0) {
                recentBalls.slice(-18).forEach(b => {
                    recentBallsElements.push(getTvBallBadge(b));
                });
            } else if (Array.isArray(data.commentary) && data.commentary.length > 0) {
                data.commentary.slice(0, 12).reverse().forEach(comm => {
                    const text = String(comm.text || comm.event || '').toLowerCase();
                    let sym = '0';
                    if (text.includes('six') || text.includes('6 runs')) sym = '6';
                    else if (text.includes('four') || text.includes('4 runs')) sym = '4';
                    else if (text.includes('out') || text.includes('wicket')) sym = 'W';
                    else if (text.includes('wide')) sym = 'Wd';
                    else if (text.includes('no ball')) sym = 'Nb';
                    else if (text.includes('1 run')) sym = '1';
                    else if (text.includes('2 runs')) sym = '2';
                    else if (text.includes('3 runs')) sym = '3';
                    recentBallsElements.push(getTvBallBadge(sym));
                });
            }
        }

        const recentBallsHtml = recentBallsElements.length > 0 ? recentBallsElements.join('') : '<span class="text-white/80 text-sm sm:text-base font-bold italic">Ball-by-ball updates will appear here as each ball is bowled...</span>';
        const last5OversText = computeLast5Overs(crease.recentDeliveries, crease.last10Overs, currentCRR, fowList, c1Score + ' ' + c2Score);
        const tossText = data.toss ? String(data.toss) : (data.description || '');

        container.innerHTML = `
            <div class="tv-broadcast-wrapper text-white flex flex-col">
                <!-- 1. TOP GIANT SPLIT BROADCAST HEADER (Sports Dynasty Emerald & Obsidian) -->
                <div class="tv-pro-header">
                    <!-- Team 1 Wing -->
                    <div class="tv-pro-team-left px-3 py-2.5 sm:px-5 sm:py-3.5 flex items-center gap-3 sm:gap-4">
                        <div class="relative z-10 w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-slate-950/70 border-2 ${c1IsBatting ? 'border-[#00ff88] shadow-[0_0_16px_rgba(0,255,136,0.45)]' : 'border-emerald-300/60'} p-1 flex items-center justify-center shrink-0 shadow-xl">
                            ${renderTeamLogo(c1Name, c1.logo, 'w-11 h-11 sm:w-16 sm:h-16 rounded-full object-contain')}
                        </div>
                        <div class="relative z-10 min-w-0 flex-1">
                            <div class="flex items-center gap-2">
                                <span class="text-sm sm:text-xl font-black uppercase tracking-wider text-white drop-shadow truncate">${c1Abbr}</span>
                                ${c1IsBatting ? '<span class="px-2 py-0.5 rounded bg-[#00ff88] text-slate-950 text-[10px] sm:text-xs font-black uppercase">BAT</span>' : ''}
                            </div>
                            <div class="font-black text-3xl sm:text-5xl lg:text-6xl ${c1IsBatting ? 'text-[#00ff88] drop-shadow-[0_0_14px_rgba(0,255,136,0.45)]' : 'text-white'} leading-none tracking-tight mt-0.5">
                                ${c1Split.main}
                            </div>
                            ${c1Split.overs ? `
                                <div class="text-base sm:text-2xl font-black text-amber-300 leading-tight mt-0.5 tracking-wide drop-shadow">${c1Split.overs}</div>
                            ` : ''}
                        </div>
                    </div>

                    <!-- Center Status Box -->
                    <div class="tv-pro-center-box px-3 py-2 sm:px-5 sm:py-3 flex flex-col items-center justify-center text-center">
                        <div class="flex items-center gap-1.5 mb-0.5">
                            ${isLive ? '<span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>' : ''}
                            <span class="text-xs sm:text-sm font-black uppercase tracking-widest text-rose-400">${centerBoxTop}</span>
                        </div>
                        <div class="text-xl sm:text-3xl lg:text-4xl font-black uppercase tracking-wider text-[#00ff88] leading-tight drop-shadow-[0_0_12px_rgba(0,255,136,0.4)]">
                            ${centerBoxMain}
                        </div>
                    </div>

                    <!-- Team 2 Wing -->
                    <div class="tv-pro-team-right px-3 py-2.5 sm:px-5 sm:py-3.5 flex items-center justify-end gap-3 sm:gap-4 text-right">
                        <div class="relative z-10 min-w-0 flex-1">
                            <div class="flex items-center justify-end gap-2">
                                ${c2IsBatting ? '<span class="px-2 py-0.5 rounded bg-[#00ff88] text-slate-950 text-[10px] sm:text-xs font-black uppercase">BAT</span>' : ''}
                                <span class="text-sm sm:text-xl font-black uppercase tracking-wider text-white drop-shadow truncate">${c2Abbr}</span>
                            </div>
                            <div class="font-black text-3xl sm:text-5xl lg:text-6xl ${c2IsBatting ? 'text-[#00ff88] drop-shadow-[0_0_14px_rgba(0,255,136,0.45)]' : 'text-white'} leading-none tracking-tight mt-0.5">
                                ${c2Split.main}
                            </div>
                            ${c2Split.overs ? `
                                <div class="text-base sm:text-2xl font-black text-amber-300 leading-tight mt-0.5 tracking-wide drop-shadow">${c2Split.overs}</div>
                            ` : ''}
                        </div>
                        <div class="relative z-10 w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-slate-950/70 border-2 ${c2IsBatting ? 'border-[#00ff88] shadow-[0_0_16px_rgba(0,255,136,0.45)]' : 'border-slate-400/60'} p-1 flex items-center justify-center shrink-0 shadow-xl">
                            ${renderTeamLogo(c2Name, c2.logo, 'w-11 h-11 sm:w-16 sm:h-16 rounded-full object-contain')}
                        </div>
                    </div>
                </div>

                <!-- 2. EMERALD-TEAL TELEMETRY STRIP (Large CRR | RRR | PARTNERSHIP | NEED EQUATION) -->
                <div class="tv-pro-telemetry-bar px-3 py-2 sm:px-5 sm:py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm sm:text-lg lg:text-xl font-black uppercase tracking-wide">
                        <span>CRR : <span class="text-[#00ff88]">${currentCRR}</span></span>
                        ${liveRRR ? `<span>RRR : <span class="text-amber-300">${liveRRR}</span></span>` : (!isTestMatch && projectedScore !== '-' ? `<span>PR. SCORE : <span class="text-amber-300">${projectedScore}</span></span>` : '')}
                        <span>PARTNERSHIP : <span class="text-sky-300">${pshipStr}</span></span>
                    </div>
                    <div class="text-sm sm:text-lg lg:text-xl font-black uppercase tracking-wide text-white drop-shadow">
                        ${headlineEquation}
                    </div>
                </div>

                <!-- 3. CRIMSON BRAND BANNER + LARGE OVER-BY-OVER BALL STRIP -->
                <div class="tv-pro-overs-strip flex flex-col lg:flex-row items-stretch">
                    <div class="tv-pro-brand-tag px-4 py-2 sm:px-6 sm:py-2.5 flex items-center justify-center lg:justify-start shrink-0">
                        <span class="text-base sm:text-xl lg:text-2xl font-black uppercase tracking-wider text-white drop-shadow">SPORTS DYNASTY LIVE</span>
                    </div>
                    <div class="flex-1 px-3 py-2 sm:px-4 flex items-center gap-2 overflow-x-auto custom-scrollbar">
                        ${recentBallsHtml}
                    </div>
                </div>

                <!-- 4. LAST WICKET RED RIBBON + TV STREAMER ACTION CONTROLS -->
                <div class="tv-pro-wicket-ribbon px-3 py-2 sm:px-5 flex flex-wrap items-center justify-between gap-2.5">
                    <div class="flex items-center gap-2 text-sm sm:text-base lg:text-lg font-black uppercase tracking-wide">
                        <span class="text-[#fde047]">LAST WKT :</span>
                        <span class="text-white">${escapeQuotes(lastWktStr)}</span>
                    </div>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button onclick="window.triggerCheerleaderCelebration('four')" class="tv-cheer-btn tv-cheer-btn-four px-3 py-1.5 rounded-lg font-mono text-xs sm:text-sm font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs" title="Cheerleader Boundary 4 Celebration & Female Voice">
                            <span>💃</span>
                            <span>4 BOUNDARY</span>
                        </button>
                        <button onclick="window.triggerCheerleaderCelebration('six')" class="tv-cheer-btn tv-cheer-btn-six px-3 py-1.5 rounded-lg font-mono text-xs sm:text-sm font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs" title="Cheerleader Maximum 6 Celebration & Female Voice">
                            <span>💃</span>
                            <span>6 SIX</span>
                        </button>
                        <button onclick="window.triggerWicketCelebration()" class="tv-cheer-btn tv-cheer-btn-wicket px-3 py-1.5 rounded-lg font-mono text-xs sm:text-sm font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs" title="Wicket Dismissal Celebration & Female Voice">
                            <span>⚡</span>
                            <span>WICKET</span>
                        </button>
                        <button onclick="window.announceOverSummary(null, undefined, true)" class="tv-cheer-btn px-3 py-1.5 rounded-lg font-mono text-xs sm:text-sm font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs bg-sky-500/25 border border-sky-400/60 text-sky-200 hover:bg-sky-500/45" title="Voice Announcement of Running Innings Score & Wickets after Over">
                            <span>🎙️</span>
                            <span>OVER SCORE</span>
                        </button>
                        <button onclick="window.toggleTvAudio()" class="tv-audio-toggle-btn px-3 py-1.5 rounded-lg font-mono text-xs sm:text-sm font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs ${tvSoundEnabled ? 'bg-amber-500/25 border border-amber-400/60 text-amber-200' : 'bg-rose-500/25 border border-rose-400/60 text-rose-200'}" title="Toggle Female Commentary Voice & Crowd Cheering">
                            <span>${tvSoundEnabled ? '🔊' : '🔇'}</span>
                            <span>${tvSoundEnabled ? 'VOICE: ON' : 'VOICE: OFF'}</span>
                        </button>
                        <button onclick="toggleTvFullscreen()" class="px-3 py-1.5 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/45 text-emerald-200 border border-emerald-400/60 font-mono text-xs sm:text-sm font-black flex items-center gap-1 transition active:scale-95 cursor-pointer shadow-xs" title="Toggle 1080p Fullscreen for OBS Stream">
                            <i data-lucide="maximize" class="w-4 h-4"></i>
                            <span id="tv-fs-btn-text">OBS 1080p Mode</span>
                        </button>
                    </div>
                </div>

                <!-- 5. STADIUM GREEN TURF ARENA + WIN PROBABILITY / EXTRAS -->
                <div class="tv-pro-turf px-4 py-3.5 sm:px-6 sm:py-5 flex flex-col items-center justify-center gap-2.5 text-center border-b border-white/15">
                    <div class="flex flex-wrap items-center justify-center gap-3 text-sm sm:text-base font-bold text-white drop-shadow">
                        <span class="bg-black/45 px-3 py-1 rounded-full border border-white/20">${escapeQuotes(data.description || data.title || 'Live Match Center')}</span>
                        <span class="bg-black/45 px-3 py-1 rounded-full border border-amber-400/35 text-[#fde047]">EXTRAS: ${extrasStr}</span>
                        ${last5OversText ? `<span class="bg-black/45 px-3 py-1 rounded-full border border-emerald-400/35 text-emerald-300">LAST 5 OV: ${last5OversText}</span>` : ''}
                    </div>
                    ${winProbHtml ? `<div class="w-full flex justify-center">${winProbHtml}</div>` : ''}
                    ${tossText && tossText !== (data.description || '') ? `<div class="text-xs sm:text-sm font-bold text-emerald-200">${escapeQuotes(tossText)}</div>` : ''}
                </div>

                <!-- 6. BOTTOM 3-COLUMN GIANT PLAYER CARDS (BATSMAN 1 | BATSMAN 2 | BOWLER) -->
                <div class="p-3 sm:p-4 bg-[#02140e]/95 grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                    ${battersCardsHtml}
                    ${bowlerCardHtml}
                </div>
            </div>
        `;

        // Auto-Cheerleader celebration check on live score updates
        try {
            const activeMatchKey = String(data.matchId || data.id || data.eventId || appState.selectedEventId || 'match');
            const recentOversList = crease.recentOvers || data.recentOvers || [];
            let latestOver = null;
            let balls = [];
            let latestBall = null;
            let ballSym = '';
            let ballSig = '';

            if (recentOversList.length > 0) {
                latestOver = recentOversList[recentOversList.length - 1];
                balls = latestOver.balls || [];
                if (balls.length > 0) {
                    latestBall = balls[balls.length - 1];
                    ballSym = String(latestBall.symbol || latestBall.text || '').trim();
                    ballSig = `${activeMatchKey}_${latestOver.overNumber}_b${latestBall.ballNumber || balls.length}_${ballSym}`;
                }
            } else if (Array.isArray(crease.recentDeliveries) && crease.recentDeliveries.length > 0) {
                const flatBalls = crease.recentDeliveries.filter(d => String(d).trim() !== '|');
                if (flatBalls.length > 0) {
                    ballSym = String(flatBalls[flatBalls.length - 1]).trim();
                    ballSig = `${activeMatchKey}_flat_${flatBalls.length}_${ballSym}`;
                }
            }

            if (ballSig) {
                if (window._lastCelebratedMatchId !== activeMatchKey || window._lastCelebratedBallSig === undefined) {
                    window._lastCelebratedMatchId = activeMatchKey;
                    window._lastCelebratedBallSig = ballSig;
                } else if (window._lastCelebratedBallSig !== ballSig) {
                    window._lastCelebratedBallSig = ballSig;
                    const bUpper = ballSym.toUpperCase();
                    const ballRuns = latestBall && latestBall.runs !== undefined ? Number(latestBall.runs) : NaN;
                    const isWicketBall = bUpper === 'W' || (bUpper.includes('W') && !bUpper.includes('WD')) || Boolean(latestBall && latestBall.isWicket);
                    const isSixBall = ballSym === '6' || /^6(?:NB)?$/i.test(ballSym) || ballRuns === 6;
                    const isFourBall = !isSixBall && (ballSym === '4' || /^4(?:NB|B|LB)?$/i.test(ballSym) || ballRuns === 4);

                    let ballCelebrationDelay = 0;
                    if (isWicketBall) {
                        window.triggerWicketCelebration();
                        ballCelebrationDelay = 3200;
                    } else if (isSixBall) {
                        window.triggerCheerleaderCelebration('six');
                        ballCelebrationDelay = 3500;
                    } else if (isFourBall) {
                        window.triggerCheerleaderCelebration('four');
                        ballCelebrationDelay = 3200;
                    }

                    // Auto-voice announcement of running innings score & wickets after each over completes
                    try {
                        const innScoreDetails = getRunningInningsScoreDetails(data);
                        const currentOverNum = (latestOver && latestOver.overNumber !== undefined) ? parseInt(latestOver.overNumber, 10) : (innScoreDetails ? Math.floor(innScoreDetails.overs) : 0);

                        const legalBalls = balls.filter(b => {
                            const s = String(b.symbol || b.text || '').toLowerCase().trim();
                            return s !== 'wd' && s !== 'nb' && !s.includes('wd') && !s.includes('wide') && !s.includes('nb');
                        }).length;

                        const isOverCompleted = (legalBalls >= 6) || (innScoreDetails && innScoreDetails.overs > 0 && (innScoreDetails.overs % 1 === 0));

                        if (isOverCompleted && currentOverNum > 0) {
                            const overSig = `${activeMatchKey}_ov${currentOverNum}`;
                            if (window._lastAnnouncedOverSig !== overSig) {
                                window._lastAnnouncedOverSig = overSig;
                                const delay = ballCelebrationDelay > 0 ? (ballCelebrationDelay + 400) : 800;
                                setTimeout(() => {
                                    window.announceOverSummary(data, currentOverNum);
                                }, delay);
                            }
                        }
                    } catch(ove) {
                        console.warn("Over announcement check error:", ove);
                    }
                }
            }
        } catch(ce) {
            console.warn('Cheer auto check error:', ce);
        }

        safeCreateIcons();
    } catch(err) {
        console.error("renderTvStreamTab error:", err);
    }
}


// Squads & Match Info Tabs
// -------------------------------------------------------------

function renderSquadsTab(data) {
    const container = document.getElementById('squads-container');
    if (!container) return;

    const squads = data.squads || [];
    if (squads.length === 0) {
        container.innerHTML = `<div class="col-span-2 text-center py-8 text-slate-400 text-xs">Squad information not available for this match.</div>`;
        return;
    }

    container.innerHTML = squads.map(sq => {
        const playingXI = (sq.playingXI && sq.playingXI.length > 0) ? sq.playingXI : (sq.players || []).slice(0, 11);
        const bench = (sq.bench && sq.bench.length > 0) ? sq.bench : (sq.fullSquad ? sq.fullSquad.slice(11) : (sq.players || []).slice(11));
        const totalCount = sq.fullSquad ? sq.fullSquad.length : (playingXI.length + bench.length);

        return `
            <div class="bg-white dark:bg-dark-900/90 p-4 rounded-xl border border-slate-200 dark:border-gray-800 space-y-4 shadow-xs">
                <!-- Team Header -->
                <div class="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-gray-800">
                    <div class="flex items-center space-x-3">
                        ${sq.teamLogo ? `<img src="${sq.teamLogo}" class="w-8 h-8 object-contain rounded-lg p-0.5 bg-slate-50 dark:bg-dark-800 border border-slate-200 dark:border-gray-700" onerror="this.style.display='none'">` : ''}
                        <div>
                            <h4 class="font-black text-slate-900 dark:text-white text-sm sm:text-base">${sq.teamName}</h4>
                            <span class="text-[10px] text-slate-500 dark:text-gray-400 font-mono">Squad: ${totalCount} Players</span>
                        </div>
                    </div>
                    <span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        Playing 11
                    </span>
                </div>

                <!-- PLAYING XI SECTION -->
                <div class="space-y-2">
                    <div class="flex items-center justify-between">
                        <h5 class="text-xs font-black font-mono uppercase tracking-wider text-emerald-600 dark:text-[#00ff88] flex items-center gap-1.5">
                            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                            Playing XI (${playingXI.length})
                        </h5>
                        <span class="text-[10px] font-mono text-slate-400">Match XI</span>
                    </div>
                    <div class="space-y-1.5 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar text-xs">
                        ${(() => {
                            let teamWkFound = false;
                            return playingXI.map(p => {
                                const isC = Boolean(p.captain || p.isCaptain || /\(c\)/i.test(p.name) || /\(c\s*&/i.test(p.name));
                                let isWk = Boolean(p.wicketKeeper || p.isWicketKeeper || /\(wk\)/i.test(p.name) || /&\s*wk\)/i.test(p.name));
                                if (isWk) {
                                    if (!teamWkFound) {
                                        teamWkFound = true;
                                    } else {
                                        isWk = false;
                                    }
                                }
                                const cleanPName = p.name.replace(/\s*\([^\)]*\)/g, '').trim();
                                let tag = '';
                                if (isC && isWk) {
                                    tag = '<span class="text-[9.5px] px-1.5 py-0.2 rounded font-black font-mono bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c & wk)</span>';
                                } else if (isC) {
                                    tag = '<span class="text-[9.5px] px-1.5 py-0.2 rounded font-black font-mono bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c)</span>';
                                } else if (isWk) {
                                    tag = '<span class="text-[9.5px] px-1.5 py-0.2 rounded font-black font-mono bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 shrink-0 select-none">(wk)</span>';
                                }
                                return `
                                <div onclick="openPlayerProfile('${p.id || ''}', '${cleanPName.replace(/'/g, "\\'")}')" 
                                     class="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-dark-800/70 border border-slate-200/90 dark:border-gray-800 hover:border-emerald-500 dark:hover:border-emerald-500/70 transition cursor-pointer group/sq" title="View Profile & Stats of ${cleanPName}">
                                    <div class="flex items-center space-x-2.5 truncate">
                                        ${renderPlayerAvatar(cleanPName, p.headshot, 'w-6 h-6 rounded-full ring-1 ring-slate-200 dark:ring-gray-700 shrink-0')}
                                        <div class="flex items-center gap-1.5 truncate">
                                            <span class="font-bold text-slate-900 dark:text-white group-hover/sq:text-[#00ff88] group-hover/sq:underline truncate text-xs">${cleanPName}</span>
                                            ${tag}
                                        </div>
                                    </div>
                                    <span class="text-[10px] text-slate-500 dark:text-gray-400 group-hover/sq:text-emerald-400 font-mono font-semibold shrink-0 ml-2">${p.role || 'Player'}</span>
                                </div>
                            `;
                            }).join('');
                        })()}
                    </div>
                </div>

                <!-- BENCH SECTION (Cricbuzz Style) -->
                ${bench.length > 0 ? `
                    <div class="space-y-2 pt-3 border-t border-slate-200 dark:border-gray-800">
                        <div class="flex items-center justify-between">
                            <h5 class="text-xs font-black font-mono uppercase tracking-wider text-slate-600 dark:text-gray-300 flex items-center gap-1.5">
                                <i data-lucide="armchair" class="w-3.5 h-3.5 text-slate-400"></i>
                                On the Bench (${bench.length})
                            </h5>
                            <span class="text-[10px] font-mono text-slate-400">Rest of Squad</span>
                        </div>
                        <div class="space-y-1.5 max-h-[300px] overflow-y-auto pr-1 custom-scrollbar text-xs">
                            ${bench.map(p => {
                                const isC = Boolean(p.captain || p.isCaptain || /\(c\)/i.test(p.name));
                                const isWk = Boolean(p.wicketKeeper || p.isWicketKeeper || /\(wk\)/i.test(p.name));
                                const cleanPName = p.name.replace(/\s*\([^\)]*\)/g, '').trim();
                                let tag = '';
                                if (isC && isWk) {
                                    tag = '<span class="text-[9.5px] px-1.5 py-0.2 rounded font-black font-mono bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c & wk)</span>';
                                } else if (isC) {
                                    tag = '<span class="text-[9.5px] px-1.5 py-0.2 rounded font-black font-mono bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none">(c)</span>';
                                } else if (isWk) {
                                    tag = '<span class="text-[9.5px] px-1.5 py-0.2 rounded font-black font-mono bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 shrink-0 select-none">(wk)</span>';
                                }
                                return `
                                    <div onclick="openPlayerProfile('${p.id || ''}', '${cleanPName.replace(/'/g, "\\'")}')" 
                                         class="flex items-center justify-between p-2 rounded-lg bg-slate-50/60 dark:bg-dark-800/40 border border-slate-100 dark:border-gray-800/60 hover:border-slate-300 dark:hover:border-gray-700 transition cursor-pointer group/sq" title="View Profile & Stats of ${cleanPName}">
                                        <div class="flex items-center space-x-2.5 truncate">
                                            ${renderPlayerAvatar(cleanPName, p.headshot, 'w-6 h-6 rounded-full ring-1 ring-slate-200 dark:ring-gray-700 shrink-0 opacity-80')}
                                            <div class="flex items-center gap-1.5 truncate">
                                                <span class="font-semibold text-slate-700 dark:text-gray-300 group-hover/sq:text-emerald-500 truncate text-xs">${cleanPName}</span>
                                                ${tag}
                                            </div>
                                        </div>
                                        <span class="text-[10px] text-slate-400 font-mono shrink-0 ml-2">${p.role || 'Player'}</span>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');

    safeCreateIcons();
}

function renderMatchInfoTab(data) {
    const container = document.getElementById('match-info-content');
    if (!container) return;

    const potm = data.playerOfTheMatch;
    const pots = data.playerOfTheSeries;

    container.innerHTML = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            ${potm ? `
                <div class="col-span-1 sm:col-span-2 p-3.5 sm:p-4 rounded-xl bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent dark:from-amber-950/40 dark:via-dark-900/80 dark:to-dark-900 border border-amber-500/40 shadow-xs flex items-center justify-between gap-4">
                    <div class="flex items-center gap-3.5 min-w-0">
                        <div class="relative shrink-0">
                            <div class="w-13 h-13 sm:w-14 sm:h-14 rounded-full overflow-hidden border-2 border-amber-400 shadow-md bg-white dark:bg-dark-800 flex items-center justify-center">
                                <img src="${potm.headshot || 'https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png'}" 
                                     alt="${escapeQuotes(potm.name)}" 
                                     class="w-full h-full object-cover object-top" 
                                     onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';">
                            </div>
                            <span class="absolute -bottom-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-amber-500 text-white flex items-center justify-center text-[10px] sm:text-xs shadow-sm font-bold">🏆</span>
                        </div>
                        <div class="min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-xs font-mono font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1">
                                    <i data-lucide="award" class="w-4 h-4 text-amber-500"></i>
                                    <span>${escapeQuotes(potm.title || 'Player of the Match')}</span>
                                </span>
                                ${potm.teamName ? `<span class="text-xs text-slate-500 dark:text-gray-400 font-medium truncate">• ${escapeQuotes(potm.teamName)}</span>` : ''}
                            </div>
                            <div class="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2.5 mt-0.5 truncate">
                                <span class="truncate">${escapeQuotes(potm.name)}</span>
                                ${potm.performance ? `<span class="text-xs font-mono font-bold px-2.5 py-0.5 rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 shrink-0">${escapeQuotes(potm.performance)}</span>` : ''}
                            </div>
                        </div>
                    </div>
                    ${potm.teamLogo ? `
                        <div class="shrink-0 hidden sm:block">
                            <img src="${potm.teamLogo}" alt="" class="w-11 h-11 sm:w-12 sm:h-12 object-contain rounded-xl p-1 bg-white/80 dark:bg-dark-800 border border-slate-200 dark:border-gray-700 shadow-xs" onerror="this.style.display='none'">
                        </div>
                    ` : ''}
                </div>
            ` : ''}
            ${pots ? `
                <div class="col-span-1 sm:col-span-2 p-3.5 sm:p-4 rounded-xl bg-gradient-to-r from-purple-500/15 via-purple-500/5 to-transparent dark:from-purple-950/40 dark:via-dark-900/80 dark:to-dark-900 border border-purple-500/40 shadow-xs flex items-center justify-between gap-4">
                    <div class="flex items-center gap-3.5 min-w-0">
                        <div class="relative shrink-0">
                            <div class="w-13 h-13 sm:w-14 sm:h-14 rounded-full overflow-hidden border-2 border-purple-400 shadow-md bg-white dark:bg-dark-800 flex items-center justify-center">
                                <img src="${pots.headshot || 'https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png'}" 
                                     alt="${escapeQuotes(pots.name)}" 
                                     class="w-full h-full object-cover object-top" 
                                     onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png';">
                            </div>
                            <span class="absolute -bottom-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-purple-600 text-white flex items-center justify-center text-[10px] sm:text-xs shadow-sm font-bold">🎖️</span>
                        </div>
                        <div class="min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-xs font-mono font-black uppercase tracking-wider text-purple-700 dark:text-purple-400 flex items-center gap-1">
                                    <i data-lucide="award" class="w-4 h-4 text-purple-500"></i>
                                    <span>${escapeQuotes(pots.title || 'Player of the Series')}</span>
                                </span>
                                ${pots.teamName ? `<span class="text-xs text-slate-500 dark:text-gray-400 font-medium truncate">• ${escapeQuotes(pots.teamName)}</span>` : ''}
                            </div>
                            <div class="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2.5 mt-0.5 truncate">
                                <span class="truncate">${escapeQuotes(pots.name)}</span>
                                ${pots.performance ? `<span class="text-xs font-mono font-bold px-2.5 py-0.5 rounded-md bg-purple-500/20 text-purple-800 dark:text-purple-300 border border-purple-500/30 shrink-0">${escapeQuotes(pots.performance)}</span>` : ''}
                            </div>
                        </div>
                    </div>
                    ${pots.teamLogo ? `
                        <div class="shrink-0 hidden sm:block">
                            <img src="${pots.teamLogo}" alt="" class="w-11 h-11 sm:w-12 sm:h-12 object-contain rounded-xl p-1 bg-white/80 dark:bg-dark-800 border border-slate-200 dark:border-gray-700 shadow-xs" onerror="this.style.display='none'">
                        </div>
                    ` : ''}
                </div>
            ` : ''}
            <div class="bg-white dark:bg-dark-800/80 p-3.5 rounded-xl border border-slate-200 dark:border-gray-800">
                <span class="text-slate-500 dark:text-gray-400 font-medium block mb-1">Match Title</span>
                <span class="font-bold text-slate-800 dark:text-gray-200">${data.title}</span>
            </div>
            <div class="bg-white dark:bg-dark-800/80 p-3.5 rounded-xl border border-slate-200 dark:border-gray-800">
                <span class="text-slate-500 dark:text-gray-400 font-medium block mb-1">Venue & Location</span>
                <span class="font-bold text-slate-800 dark:text-gray-200">${data.location || 'Stadium'} ${data.city ? `(${data.city})` : ''}</span>
            </div>
            <div class="bg-white dark:bg-dark-800/80 p-3.5 rounded-xl border border-slate-200 dark:border-gray-800">
                <span class="text-slate-500 dark:text-gray-400 font-medium block mb-1">Match Description</span>
                <span class="text-slate-700 dark:text-gray-300">${data.description}</span>
            </div>
            <div class="bg-white dark:bg-dark-800/80 p-3.5 rounded-xl border border-slate-200 dark:border-gray-800">
                <span class="text-slate-500 dark:text-gray-400 font-medium block mb-1">Current Situation</span>
                <span class="font-bold text-[#059669] dark:text-emerald-400 uppercase font-sans">${data.leadSummary || data.statusDetail}</span>
            </div>
        </div>
    `;
    safeCreateIcons();
}

// -------------------------------------------------------------
// Per-Series Tournament Points Table Engine
// -------------------------------------------------------------


async function renderMatchPointsTableTab(matchData) {
    const container = document.getElementById('match-points-table-content');
    if (!container) return;

    // Guard: Bilateral series do not have tournament points tables
    if (isBilateralSeries(matchData)) {
        container.innerHTML = `
            <div class="hud-glass-panel rounded-2xl p-8 border border-slate-200/80 dark:border-gray-800 text-center space-y-3">
                <div class="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
                    <i data-lucide="trophy" class="w-6 h-6"></i>
                </div>
                <h4 class="font-black text-slate-900 dark:text-white text-base">Points Table Not Applicable</h4>
                <p class="text-xs text-slate-500 dark:text-gray-400 max-w-md mx-auto">
                    This is a bilateral series between two teams. Points tables are only maintained for multi-team tournaments (3 or more teams).
                </p>
            </div>
        `;
        safeCreateIcons();
        return;
    }

    const leagueName = String(matchData.leagueName || matchData.description || matchData.seriesTitle || '').toLowerCase();
    const c1Name = String((matchData.competitors && matchData.competitors[0]?.name) || '').toLowerCase();
    const c2Name = String((matchData.competitors && matchData.competitors[1]?.name) || '').toLowerCase();

    // 1. Direct official tournament standings from matchData (ESPN provided)
    if (matchData.standings && matchData.standings.length > 0) {
        const tournamentTitle = matchData.leagueName || (matchData.description ? matchData.description.split(',')[0].trim() : "Tournament Standings");
        const activeSeries = {
            id: 'match-standings',
            title: tournamentTitle,
            type: 'Tournament Standings',
            status: 'Live Standings',
            dates: matchData.date || '2026',
            groups: matchData.standings,
            standings: matchData.standings[0]?.teams || []
        };
        renderTournamentPointsTableHTML(container, activeSeries, c1Name, c2Name, matchData);
        return;
    }

    // 2. Fetch featured series list if not already cached
    if (!appState.seriesData || appState.seriesData.length === 0) {
        container.innerHTML = `
            <div class="p-8 text-center text-slate-400">
                <i data-lucide="loader-2" class="w-6 h-6 animate-spin mx-auto mb-2 text-emerald-500"></i>
                <p class="text-xs font-bold">Loading official tournament points table...</p>
            </div>
        `;
        try {
            const resp = await fetch('/api/series');
            if (resp.ok) {
                const json = await resp.json();
                appState.seriesData = json.series || [];
            }
        } catch(e) {
            console.warn("Series fetch error:", e);
        }
    }

    const seriesList = appState.seriesData || [];

    // Match series against title or keywords ONLY (Do NOT match on single team names)
    let matchedSeries = seriesList.find(s => {
        if (!s.standings || s.standings.length === 0) return false;
        const sTitle = (s.title || '').toLowerCase();
        if (leagueName && (leagueName.includes(sTitle) || sTitle.includes(leagueName))) return true;
        const keywords = s.keywords || [sTitle];
        return keywords.some(kw => {
            const lk = kw.toLowerCase();
            return leagueName.includes(lk) || lk.includes(leagueName);
        });
    });

    if (!matchedSeries && c1Name && c2Name) {
        // Fallback: match ONLY if BOTH competitors are present in the same standings table
        matchedSeries = seriesList.find(s => {
            if (!s.standings || s.standings.length === 0) return false;
            const allTeams = (s.standings || []).map(t => String(t.team || '').toLowerCase());
            return allTeams.some(t => t.includes(c1Name) || c1Name.includes(t)) &&
                   allTeams.some(t => t.includes(c2Name) || c2Name.includes(t));
        });
    }

    // STRICT CHECK: If NO series matched, DO NOT SHOW NAMIBIA OR UNRELATED TOURNAMENTS!
    if (!matchedSeries) {
        container.innerHTML = `
            <div class="hud-glass-panel rounded-2xl p-8 border border-slate-200/80 dark:border-gray-800 text-center space-y-3">
                <div class="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
                    <i data-lucide="trophy" class="w-6 h-6"></i>
                </div>
                <h4 class="font-black text-slate-900 dark:text-white text-base">Points Table Not Applicable</h4>
                <p class="text-xs text-slate-500 dark:text-gray-400 max-w-md mx-auto">
                    Points tables are only available for multi-team tournaments (3 or more teams). Bilateral series and single matches do not have tournament standings.
                </p>
            </div>
        `;
        safeCreateIcons();
        return;
    }

    renderTournamentPointsTableHTML(container, matchedSeries, c1Name, c2Name, matchData);
}

function renderTournamentPointsTableHTML(container, activeSeries, c1Name = '', c2Name = '', matchData = null, selectedGroupIndex = -1) {
    if (!container || !activeSeries) return;

    // Support multi-group tournaments (e.g. Group A & Group B in Women's Asia Cup)
    const groups = activeSeries.groups || [];
    let currentTeams = activeSeries.standings || [];
    let activeGroupName = '';

    if (groups.length > 0) {
        if (selectedGroupIndex < 0 || selectedGroupIndex >= groups.length) {
            // Automatically select group containing the current match's teams
            selectedGroupIndex = groups.findIndex(g => {
                const gTeams = (g.teams || []).map(t => String(t.team || '').toLowerCase());
                return gTeams.some(t => (c1Name && t.includes(c1Name)) || (c2Name && t.includes(c2Name)));
            });
            if (selectedGroupIndex < 0) selectedGroupIndex = 0;
        }
        currentTeams = groups[selectedGroupIndex]?.teams || [];
        activeGroupName = groups[selectedGroupIndex]?.group || groups[selectedGroupIndex]?.name || `Group ${selectedGroupIndex + 1}`;
    }

    const hasStandings = currentTeams && currentTeams.length > 0;

    container.innerHTML = `
        <div class="hud-glass-panel rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-emerald-500/30 shadow-lg space-y-4">
            <!-- Header -->
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-gray-800 pb-3">
                <div class="flex items-center space-x-3">
                    <div class="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white shadow-[0_0_15px_rgba(245,158,11,0.4)] shrink-0">
                        <i data-lucide="trophy" class="w-5 h-5"></i>
                    </div>
                    <div>
                        <div class="flex items-center gap-2 flex-wrap">
                            <h3 class="text-base sm:text-lg font-black text-slate-900 dark:text-white">${activeSeries.title}</h3>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-emerald-500/20 text-emerald-700 dark:text-[#00ff88] border border-emerald-500/40">${activeSeries.status || 'Active'}</span>
                        </div>
                        <p class="text-xs text-slate-500 dark:text-gray-400">${activeSeries.dates || ''} • <span class="font-bold text-emerald-600 dark:text-emerald-400">${activeSeries.type || 'Tournament'}</span> ${activeSeries.teams ? `• ${activeSeries.teams}` : ''}</p>
                    </div>
                </div>

                <!-- Group Selector Pills (e.g. Group A & Group B) -->
                ${groups.length > 1 ? `
                    <div class="flex items-center gap-1.5 flex-wrap">
                        ${groups.map((g, gIdx) => {
                            const isCurGroup = (gIdx === selectedGroupIndex);
                            const gTitle = g.group || g.name || `Group ${gIdx + 1}`;
                            return `
                                <button onclick="selectTournamentPointsGroup(${gIdx})" 
                                        class="px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${isCurGroup ? 'bg-[#059669] text-white shadow-xs' : 'bg-slate-100 dark:bg-dark-800 text-slate-600 dark:text-gray-300 hover:text-[#059669] border border-slate-200 dark:border-gray-700'}">
                                    ${gTitle}
                                </button>
                            `;
                        }).join('')}
                    </div>
                ` : ''}
            </div>

            <!-- Active Match Teams Indicator -->
            ${(c1Name || c2Name) ? `
                <div class="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
                    <span class="flex items-center gap-1.5 font-bold">
                        <i data-lucide="info" class="w-3.5 h-3.5 text-emerald-500"></i>
                        <span>Teams playing in this match are highlighted with <span class="text-emerald-600 dark:text-[#00ff88] font-black">emerald badges</span> in the table below.</span>
                    </span>
                    ${activeGroupName ? `<span class="px-2 py-0.5 rounded font-mono font-bold text-[10px] bg-emerald-500/20 text-emerald-700 dark:text-[#00ff88]">${activeGroupName}</span>` : ''}
                </div>
            ` : ''}

            <!-- Standings Table -->
            ${hasStandings ? `
                <div class="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-gray-800">
                    <table class="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr class="bg-slate-100/80 dark:bg-dark-900/80 border-b border-slate-200 dark:border-gray-800 text-slate-500 dark:text-gray-400 font-mono text-[11px] uppercase tracking-wider">
                                <th class="py-2.5 px-3">#</th>
                                <th class="py-2.5 px-3 min-w-[150px]">Team</th>
                                <th class="py-2.5 px-2 text-right">P</th>
                                <th class="py-2.5 px-2 text-right">W</th>
                                <th class="py-2.5 px-2 text-right">L</th>
                                ${currentTeams[0]?.d !== undefined ? `<th class="py-2.5 px-2 text-right">D</th>` : ''}
                                ${currentTeams[0]?.nr !== undefined ? `<th class="py-2.5 px-2 text-right">NR</th>` : ''}
                                ${currentTeams[0]?.nrr !== undefined ? `<th class="py-2.5 px-2 text-right">NRR</th>` : ''}
                                <th class="py-2.5 px-3 text-right font-black text-slate-800 dark:text-white">PTS</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 dark:divide-gray-800/60">
                            ${currentTeams.map((st, idx) => {
                                const tNameLower = String(st.team || '').toLowerCase();
                                const isPlayingNow = (c1Name && tNameLower.includes(c1Name)) || (c2Name && tNameLower.includes(c2Name)) || (c1Name && c1Name.includes(tNameLower)) || (c2Name && c2Name.includes(tNameLower));
                                const rowHighlight = isPlayingNow ? 'bg-emerald-500/10 dark:bg-emerald-950/40 ring-1 ring-emerald-500/50' : 'hover:bg-slate-50 dark:hover:bg-dark-800/50';

                                return `
                                    <tr class="${rowHighlight} transition">
                                        <td class="py-2.5 px-3 font-mono font-bold ${idx < 2 ? 'text-amber-500 font-black' : 'text-slate-400'}">${st.rank || st.pos || (idx + 1)}</td>
                                        <td class="py-2.5 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                            ${st.logo ? `<img src="${st.logo}" alt="${st.team}" class="w-5 h-5 object-contain shrink-0" onerror="this.src='https://a.espncdn.com/i/teamlogos/cricket/500/6.png'"/>` : ''}
                                            <span class="truncate">${st.team}</span>
                                            ${isPlayingNow ? `<span class="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-[#00ff88] text-[9px] font-mono font-bold uppercase shrink-0">Playing</span>` : ''}
                                        </td>
                                        <td class="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-gray-300 font-semibold">${st.p}</td>
                                        <td class="py-2.5 px-2 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">${st.w}</td>
                                        <td class="py-2.5 px-2 text-right font-mono text-rose-500 font-bold">${st.l}</td>
                                        ${st.d !== undefined ? `<td class="py-2.5 px-2 text-right font-mono text-slate-500">${st.d}</td>` : ''}
                                        ${st.nr !== undefined ? `<td class="py-2.5 px-2 text-right font-mono text-slate-500">${st.nr}</td>` : ''}
                                        ${st.nrr !== undefined ? `<td class="py-2.5 px-2 text-right font-mono font-bold text-slate-700 dark:text-gray-300">${st.nrr}</td>` : ''}
                                        <td class="py-2.5 px-3 text-right font-mono font-black text-sm text-emerald-700 dark:text-[#00ff88] drop-shadow-xs">${st.pts}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            ` : `
                <div class="p-6 text-center text-slate-400 bg-slate-50 dark:bg-dark-900/40 rounded-xl border border-dashed border-slate-200 dark:border-gray-800">
                    <p class="text-xs">No standings recorded yet for this group.</p>
                </div>
            `}
        </div>
    `;

    safeCreateIcons();
}

function selectTournamentPointsGroup(groupIndex) {
    if (!appState.currentMatchData) return;
    const container = document.getElementById('match-points-table-content');
    const c1Name = String((appState.currentMatchData?.competitors && appState.currentMatchData.competitors[0]?.name) || '').toLowerCase();
    const c2Name = String((appState.currentMatchData?.competitors && appState.currentMatchData.competitors[1]?.name) || '').toLowerCase();
    
    if (appState.currentMatchData.standings && appState.currentMatchData.standings.length > 0) {
        const tournamentTitle = appState.currentMatchData.leagueName || (appState.currentMatchData.description ? appState.currentMatchData.description.split(',')[0].trim() : "Tournament Standings");
        const activeSeries = {
            id: 'match-standings',
            title: tournamentTitle,
            type: 'Tournament Standings',
            status: 'Live Standings',
            dates: appState.currentMatchData.date || '2026',
            groups: appState.currentMatchData.standings,
            standings: appState.currentMatchData.standings[groupIndex]?.teams || []
        };
        renderTournamentPointsTableHTML(container, activeSeries, c1Name, c2Name, appState.currentMatchData, groupIndex);
    } else {
        const seriesList = appState.seriesData || [];
        const leagueName = String(appState.currentMatchData.leagueName || appState.currentMatchData.description || '').toLowerCase();
        let matchedSeries = seriesList.find(s => {
            if (!s.standings || s.standings.length === 0) return false;
            const keywords = s.keywords || [s.title.toLowerCase()];
            return keywords.some(kw => leagueName.includes(kw.toLowerCase()));
        });
        if (matchedSeries) {
            renderTournamentPointsTableHTML(container, matchedSeries, c1Name, c2Name, appState.currentMatchData, groupIndex);
        }
    }
}

function viewMatchPointsTable(leagueId, eventId) {
    selectMatch(leagueId, eventId, false);
    setTimeout(() => {
        switchMatchTab('points-table');
        const ptEl = document.getElementById('match-points-table-content');
        if (ptEl) {
            ptEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, 250);
}

// -------------------------------------------------------------
// Interactive UI Handlers (Tabs, Search, Timers)
// -------------------------------------------------------------

function switchMainTab(targetTab) {
    if (!targetTab || ['coverage', 'commentary', 'analytics'].includes(targetTab)) {
        targetTab = 'live';
    }
    const tabButtons = document.querySelectorAll('.cricinfo-tab-btn, .main-tab-btn');
    tabButtons.forEach(b => {
        const tabAttr = b.getAttribute('data-tab');
        if (tabAttr === targetTab) {
            b.classList.add('active', 'border-[#059669]', 'text-[#059669]', 'dark:border-sky-400', 'dark:text-emerald-400');
            b.classList.remove('border-transparent', 'text-slate-500', 'dark:text-gray-400');
        } else {
            b.classList.remove('active', 'border-[#059669]', 'text-[#059669]', 'dark:border-sky-400', 'dark:text-emerald-400');
            b.classList.add('border-transparent', 'text-slate-500', 'dark:text-gray-400');
        }
    });

    appState.activeTab = targetTab;
    try {
        localStorage.setItem('sports_dynasty_active_tab', targetTab);
    } catch(e) {}

    document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('hidden'));
    const activePane = document.getElementById(`tab-${targetTab}`);
    if (activePane) activePane.classList.remove('hidden');

    if (targetTab === 'scorecard' && appState.currentMatchData) {
        renderScorecardTab(appState.currentMatchData);
    } else if (targetTab === 'standings' && appState.currentMatchData) {
        renderMatchPointsTableTab(appState.currentMatchData);
    } else if (targetTab === 'squads' && appState.currentMatchData) {
        renderSquadsTab(appState.currentMatchData);
    } else if (targetTab === 'live' && appState.currentMatchData) {
        renderCricinfoLiveTab(appState.currentMatchData);
    } else if (targetTab === 'tv' && appState.currentMatchData) {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
                if (!window._tvAudioCtx) window._tvAudioCtx = new AudioCtx();
                if (window._tvAudioCtx.state === 'suspended') window._tvAudioCtx.resume();
            }
        } catch(e) {}
        renderTvStreamTab(appState.currentMatchData);
    }
    safeCreateIcons();
}

function setupTabs() {
    const tabButtons = document.querySelectorAll('.cricinfo-tab-btn, .main-tab-btn');
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.getAttribute('data-tab');
            switchMainTab(targetTab);
        });
    });
}

function setupFilters() {
    const categoryButtons = document.querySelectorAll('.match-category-tab');
    categoryButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            categoryButtons.forEach(b => {
                b.classList.remove('bg-[#059669]', 'text-white');
                b.classList.add('text-slate-600', 'dark:text-gray-400');
            });
            btn.classList.add('bg-[#059669]', 'text-white');
            btn.classList.remove('text-slate-600', 'dark:text-gray-400');

            appState.activeCategory = btn.getAttribute('data-cat');
            renderMatchList();
        });
    });

    const commButtons = document.querySelectorAll('.comm-filter-btn');
    commButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            commButtons.forEach(b => {
                b.classList.remove('bg-[#059669]', 'text-white');
                b.classList.add('bg-slate-100', 'dark:bg-dark-900', 'text-slate-600', 'dark:text-gray-400');
            });
            btn.classList.add('bg-[#059669]', 'text-white');
            btn.classList.remove('bg-slate-100', 'dark:bg-dark-900', 'text-slate-600', 'dark:text-gray-400');

            appState.commFilter = btn.getAttribute('data-filter');
            if (appState.currentMatchData) {
                renderCommentaryTab(appState.currentMatchData);
            }
        });
    });
}

function setupSearch() {
    const searchInput = document.getElementById('match-search-input');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            appState.searchQuery = e.target.value;
            renderMatchList();
        });
    }
}

function setupRefresh() {
    const refreshBtn = document.getElementById('manual-refresh-btn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
            appState.countdown = 10;
            fetchMatches(false);
        });
    }
}

function startPollingTimer() {
    if (appState.intervalId) clearInterval(appState.intervalId);

    const timerElem = document.getElementById('countdown-timer');

    appState.intervalId = setInterval(() => {
        appState.countdown--;
        if (timerElem) timerElem.textContent = `${appState.countdown}s`;

        if (appState.countdown <= 0) {
            appState.countdown = 10;
            fetchMatches(true);
        }
    }, 1000);
}

// -------------------------------------------------------------
// Worldwide Player Profile & ESPN Cricinfo Redirection Engine
// -------------------------------------------------------------

function openEspnPlayerPage(playerId, playerName = '') {
    const cleanId = String(playerId || '').trim();
    if (cleanId && /^\d+$/.test(cleanId) && cleanId !== '0') {
        window.open(`https://www.espncricinfo.com/ci/content/player/${cleanId}.html`, '_blank', 'noopener,noreferrer');
        return;
    }
    const cleanName = String(playerName || '').trim();
    if (cleanName) {
        fetch(`/api/players/search?q=${encodeURIComponent(cleanName)}`)
            .then(res => res.json())
            .then(data => {
                if (data.players && data.players.length > 0 && data.players[0].id) {
                    window.open(`https://www.espncricinfo.com/ci/content/player/${data.players[0].id}.html`, '_blank', 'noopener,noreferrer');
                } else {
                    window.open(`https://www.espncricinfo.com/ci/content/player/search.html?search=${encodeURIComponent(cleanName)}`, '_blank', 'noopener,noreferrer');
                }
            })
            .catch(() => {
                window.open(`https://www.espncricinfo.com/ci/content/player/search.html?search=${encodeURIComponent(cleanName)}`, '_blank', 'noopener,noreferrer');
            });
    }
}

let globalSearchDebounceTimer = null;

function openPlayerSearchModal() {
    const modal = document.getElementById('player-search-modal');
    const input = document.getElementById('global-player-search-input');
    if (modal) {
        modal.classList.remove('hidden');
        setTimeout(() => {
            modal.classList.remove('opacity-0');
            const inner = modal.querySelector('.transform');
            if (inner) inner.classList.remove('scale-95');
            if (input) {
                input.focus();
                input.select();
            }
        }, 10);
        safeCreateIcons();
    }
}

function closePlayerSearchModal() {
    const modal = document.getElementById('player-search-modal');
    if (modal) {
        modal.classList.add('opacity-0');
        const inner = modal.querySelector('.transform');
        if (inner) inner.classList.add('scale-95');
        setTimeout(() => modal.classList.add('hidden'), 250);
    }
}

function handleGlobalPlayerSearch(query) {
    if (globalSearchDebounceTimer) clearTimeout(globalSearchDebounceTimer);
    const resultsContainer = document.getElementById('player-search-results');
    if (!resultsContainer) return;

    const q = String(query || '').trim();
    if (q.length < 2) {
        resultsContainer.innerHTML = `
            <div class="p-6 text-center text-xs text-slate-400 dark:text-gray-500 font-medium">
                Type a player's name above to search through thousands of international and domestic cricketers worldwide on ESPN.
            </div>
        `;
        return;
    }

    resultsContainer.innerHTML = `
        <div class="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <div class="w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
            <span>Searching ESPN cricketers for "${q}"...</span>
        </div>
    `;

    globalSearchDebounceTimer = setTimeout(async () => {
        try {
            const resp = await fetch(`/api/players/search?q=${encodeURIComponent(q)}`);
            if (!resp.ok) throw new Error("Search failed");
            const data = await resp.json();
            const players = data.players || [];

            if (players.length === 0) {
                resultsContainer.innerHTML = `
                    <div class="p-6 text-center text-xs text-slate-400 dark:text-gray-500">
                        No cricketers found matching "<span class="font-bold text-slate-700 dark:text-gray-300">${q}</span>". Try another name or spelling.
                    </div>
                `;
                return;
            }

            resultsContainer.innerHTML = players.map(p => {
                const safeName = escapeQuotes(p.name);
                return `
                <div onclick="closePlayerSearchModal(); openEspnPlayerPage('${p.id}', '${safeName}')" 
                     class="p-2.5 hover:bg-slate-50 dark:hover:bg-dark-800 flex items-center justify-between cursor-pointer transition group rounded-xl">
                    <div class="flex items-center gap-3 min-w-0">
                        <img src="${p.headshot || 'https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png'}" 
                             alt="${p.name}" class="w-9 h-9 rounded-xl object-cover object-top bg-slate-200 dark:bg-dark-700 border border-slate-200 dark:border-gray-700 shrink-0" 
                             onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png'" />
                        <div class="min-w-0">
                            <div class="flex items-center gap-1.5">
                                <h4 class="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#00ff88] transition truncate">${p.name}</h4>
                                <span class="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-[#00ff88] text-[9px] font-mono font-bold uppercase">ESPN</span>
                            </div>
                            <p class="text-xs text-slate-500 dark:text-gray-400 truncate">${p.team || p.description || 'Cricket Player'}</p>
                        </div>
                    </div>
                    <div class="text-[11px] font-mono text-emerald-600 dark:text-[#00ff88] font-bold shrink-0 flex items-center gap-1 group-hover:translate-x-0.5 transition">
                        <span>Open ESPN</span>
                        <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                    </div>
                </div>
                `;
            }).join('');
            safeCreateIcons();
        } catch (e) {
            resultsContainer.innerHTML = `<div class="p-4 text-center text-xs text-rose-500">Search error: ${e.message}</div>`;
        }
    }, 280);
}

function openPlayerProfile(playerId, playerName = '') {
    // Directly navigate to official ESPN Cricinfo player profile
    openEspnPlayerPage(playerId, playerName);
}

function closePlayerProfile() {
    const modal = document.getElementById('player-profile-modal');
    if (modal) {
        modal.classList.add('opacity-0');
        const inner = modal.querySelector('.transform');
        if (inner) inner.classList.add('scale-95');
        setTimeout(() => modal.classList.add('hidden'), 250);
    }
}

// Global modal keyboard event listener
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closePlayerProfile();
        closePlayerSearchModal();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openPlayerSearchModal();
    }
});

// -------------------------------------------------------------
// Multi-Hub Platform Navigation Controller
// -------------------------------------------------------------

function switchPlatformView(viewName) {
    if (viewName === 'rankings') {
        window.open('https://www.espncricinfo.com/rankings/content/page/211271.html', '_blank');
        return;
    }
    appState.activePlatformView = viewName;

    // Toggle platform view containers
    document.querySelectorAll('.platform-view').forEach(v => v.classList.add('hidden'));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.remove('hidden');

    // Update Desktop Nav Buttons
    document.querySelectorAll('.platform-nav-btn').forEach(btn => {
        const v = btn.getAttribute('data-view');
        if (v === viewName) {
            btn.className = 'platform-nav-btn px-3 py-1.5 rounded transition font-bold text-[#00ff88] bg-white/10 shadow-inner';
        } else {
            btn.className = 'platform-nav-btn px-3 py-1.5 rounded hover:bg-white/10 transition text-white/80';
        }
    });

    // Update Mobile Bottom Nav Buttons
    document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
        const mv = btn.getAttribute('data-mview');
        if (mv === viewName) {
            btn.className = 'mobile-nav-btn flex flex-col items-center gap-0.5 text-[#00ff88] font-black';
        } else {
            btn.className = 'mobile-nav-btn flex flex-col items-center gap-0.5 text-white/70';
        }
    });

    // Lazy load data for specific views
    if (viewName === 'news') {
        if (!appState.newsArticles || appState.newsArticles.length === 0) fetchNews();
        else renderNewsGrid(appState.currentNewsCategory);
    } else if (viewName === 'series') {
        fetchSeries();
    } else if (viewName === 'teams') {
        if (!appState.teamsList || appState.teamsList.length === 0) fetchTeams();
        else renderTeamsDirectory();
    } else if (viewName === 'rankings') {
        if (!appState.rankingsData) fetchRankings();
        else renderRankingsTable();
    }

    safeCreateIcons();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
        const targetPath = viewName === 'live' ? '/' : `/${viewName}`;
        if (window.location.pathname !== targetPath && !window.location.pathname.startsWith('/match/')) {
            history.pushState({ platformView: viewName }, '', targetPath);
        }
    } catch(e) {}
}

// -------------------------------------------------------------
// Breaking News & Editorial Hub
// -------------------------------------------------------------

async function fetchNews() {
    const container = document.getElementById('news-grid-container');
    if (!container) return;

    try {
        const resp = await fetch('/api/news');
        if (!resp.ok) throw new Error('Could not fetch news');
        const data = await resp.json();
        appState.newsArticles = data.articles || [];
        renderNewsGrid(appState.currentNewsCategory || 'all');
    } catch (e) {
        if (container) container.innerHTML = `<div class="col-span-full text-center py-8 text-rose-500 text-xs">Error loading news: ${e.message}</div>`;
    }
}

function filterNewsCategory(cat) {
    appState.currentNewsCategory = cat;
    document.querySelectorAll('.news-filter-btn').forEach(b => {
        const nc = b.getAttribute('data-ncat');
        if (nc === cat) {
            b.className = 'news-filter-btn px-3 py-1 rounded-lg text-xs font-bold bg-[#059669] text-white shadow-xs';
        } else {
            b.className = 'news-filter-btn px-3 py-1 rounded-lg text-xs font-bold bg-slate-100 dark:bg-dark-800 text-slate-600 dark:text-gray-300 hover:text-[#059669] border border-slate-200 dark:border-gray-700';
        }
    });
    renderNewsGrid(cat);
}

function renderNewsGrid(cat = 'all') {
    const container = document.getElementById('news-grid-container');
    const hero = document.getElementById('featured-news-hero');
    if (!container) return;

    const articles = (appState.newsArticles || []).filter(a => {
        if (cat === 'all') return true;
        return a.category === cat;
    });

    if (articles.length === 0) {
        container.innerHTML = `<div class="col-span-full text-center py-12 text-slate-400 text-xs font-medium">No stories found in "${cat}" category.</div>`;
        if (hero) hero.classList.add('hidden');
        return;
    }

    // Hero Article (first article if all)
    if (hero && articles.length > 0) {
        const top = articles[0];
        hero.innerHTML = `
            <div class="hud-glass-panel rounded-2xl p-5 border border-slate-200/80 dark:border-emerald-500/30 shadow-xl bg-gradient-to-r from-emerald-950/40 via-dark-900 to-transparent flex flex-col md:flex-row items-start justify-between gap-4">
                <div class="flex-1 space-y-2">
                    <div class="flex items-center gap-2">
                        <span class="px-2 py-0.5 rounded bg-rose-500/20 text-rose-500 text-[10px] font-mono font-black uppercase tracking-wider animate-pulse">BREAKING STORY</span>
                        <span class="text-[11px] font-mono text-slate-400">${top.pubDate || 'Just now'}</span>
                        <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-[#00ff88] text-[10px] font-mono font-bold">${top.category}</span>
                    </div>
                    <h3 class="text-lg sm:text-xl font-black text-slate-900 dark:text-white hover:text-[#00ff88] transition cursor-pointer" onclick="window.open('${top.link}', '_blank')">
                        ${top.title}
                    </h3>
                    <p class="text-xs sm:text-sm text-slate-600 dark:text-gray-300 line-clamp-2">${top.description || ''}</p>
                </div>
                <div class="shrink-0 flex items-center gap-2">
                    <a href="${top.link}" target="_blank" rel="noopener" class="px-4 py-2 rounded-xl bg-gradient-to-r from-[#059669] to-[#047857] hover:brightness-110 text-white font-bold text-xs flex items-center gap-1.5 shadow-[0_0_12px_rgba(5,150,105,0.4)] transition">
                        <span>Read Full Story</span>
                        <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                    </a>
                </div>
            </div>
        `;
        hero.classList.remove('hidden');
    }

    // Grid Articles (remaining)
    const gridStories = (hero ? articles.slice(1) : articles);
    container.innerHTML = gridStories.map(a => `
        <div class="hud-glass-panel rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-500/20 shadow-md hover:border-[#00ff88]/50 hover:shadow-[0_0_15px_rgba(0,255,136,0.15)] transition flex flex-col justify-between group">
            <div class="space-y-2">
                <div class="flex items-center justify-between gap-2">
                    <span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-[#00ff88] text-[9px] font-mono font-bold uppercase">${a.category}</span>
                    <span class="text-[10px] font-mono text-slate-400 truncate">${a.pubDate ? a.pubDate.split(' ').slice(0, 4).join(' ') : ''}</span>
                </div>
                <h4 class="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#00ff88] transition line-clamp-2 cursor-pointer" onclick="window.open('${a.link}', '_blank')">
                    ${a.title}
                </h4>
                <p class="text-xs text-slate-500 dark:text-gray-400 line-clamp-3 leading-relaxed">
                    ${a.description || ''}
                </p>
            </div>
            <div class="pt-3 mt-3 border-t border-slate-100 dark:border-gray-800 flex items-center justify-between">
                <span class="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                    <i data-lucide="globe" class="w-3 h-3 text-emerald-500"></i> ESPN Cricinfo
                </span>
                <a href="${a.link}" target="_blank" rel="noopener" class="text-xs font-bold text-emerald-600 dark:text-[#00ff88] hover:underline flex items-center gap-1">
                    <span>Read</span>
                    <i data-lucide="arrow-right" class="w-3 h-3"></i>
                </a>
            </div>
        </div>
    `).join('');

    safeCreateIcons();
}

// -------------------------------------------------------------
// Series & Tournament Hub
// -------------------------------------------------------------

async function fetchSeries() {
    const container = document.getElementById('series-hub-container');
    if (!container) return;

    try {
        const resp = await fetch('/api/series');
        if (!resp.ok) throw new Error('Could not fetch series');
        const data = await resp.json();
        const seriesList = data.series || [];

        container.innerHTML = seriesList.map(s => {
            const hasStandings = s.standings && s.standings.length > 0;
            const keywords = (s.keywords || [s.title.toLowerCase()]).map(k => k.toLowerCase());
            const sTitle = s.title.toLowerCase();

            // Match live matches from active feed
            const allMatches = appState.matches || [];
            const liveMatches = allMatches.filter(m => {
                if (!m.isLive) return false;
                const text = `${m.leagueName || ''} ${m.description || ''} ${m.name || ''} ${m.title || ''}`.toLowerCase();
                return keywords.some(k => text.includes(k)) || text.includes(sTitle);
            });

            // Feed matches that are recent or upcoming
            const feedRecent = allMatches.filter(m => {
                if (m.isLive) return false;
                const isPost = (m.state && ['post', 'final', 'completed'].includes(m.state.toLowerCase())) || m.isCompleted;
                if (!isPost) return false;
                const text = `${m.leagueName || ''} ${m.description || ''} ${m.name || ''} ${m.title || ''}`.toLowerCase();
                return keywords.some(k => text.includes(k)) || text.includes(sTitle);
            }).map(m => {
                const c1 = m.competitors && m.competitors[0] ? m.competitors[0] : {};
                const c2 = m.competitors && m.competitors[1] ? m.competitors[1] : {};
                return {
                    match: m.description || m.location || m.leagueName,
                    team1: c1.name || 'Team 1',
                    score1: c1.score || '',
                    team2: c2.name || 'Team 2',
                    score2: c2.score || '',
                    result: m.statusDetail || m.summary || (c1.isWinner ? `${c1.name} won` : (c2.isWinner ? `${c2.name} won` : 'Completed')),
                    date: m.date ? new Date(m.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Recent',
                    leagueId: m.leagueId,
                    id: m.id
                };
            });

            const feedUpcoming = allMatches.filter(m => {
                if (m.isLive) return false;
                const isPre = (m.state && ['pre', 'scheduled'].includes(m.state.toLowerCase())) || m.isUpcoming;
                if (!isPre) return false;
                const text = `${m.leagueName || ''} ${m.description || ''} ${m.name || ''} ${m.title || ''}`.toLowerCase();
                return keywords.some(k => text.includes(k)) || text.includes(sTitle);
            }).map(m => {
                const c1 = m.competitors && m.competitors[0] ? m.competitors[0] : {};
                const c2 = m.competitors && m.competitors[1] ? m.competitors[1] : {};
                const istFormatted = m.date ? formatMatchTimeIST(m.date) : (m.statusDetail || 'Upcoming');
                return {
                    match: m.description || m.leagueName || 'Upcoming Match',
                    team1: c1.name || 'Team 1',
                    team2: c2.name || 'Team 2',
                    date: istFormatted,
                    time: istFormatted,
                    venue: m.location || 'Stadium',
                    rawDate: m.date || ''
                };
            });

            // Combine with tournament schedule fixtures
            const staticRecent = (s.fixtures && s.fixtures.recent) ? s.fixtures.recent : [];
            const staticUpcoming = (s.fixtures && s.fixtures.upcoming) ? s.fixtures.upcoming : [];

            const recentMatches = [...feedRecent, ...staticRecent];
            const upcomingMatches = [...feedUpcoming, ...staticUpcoming];

            return `
                <div class="hud-glass-panel rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-emerald-500/30 shadow-lg space-y-4" id="series-card-${s.id}">
                    <!-- Tournament Header -->
                    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/60 dark:border-gray-800 pb-3">
                        <div class="flex items-center space-x-3">
                            <div class="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-500 font-bold shrink-0 shadow-xs">
                                <i data-lucide="trophy" class="w-5 h-5 text-amber-400"></i>
                            </div>
                            <div>
                                <h3 class="text-base sm:text-lg font-black text-slate-900 dark:text-white">${s.title}</h3>
                                <p class="text-xs text-slate-500 dark:text-gray-400">${s.dates} • <span class="font-bold text-emerald-600 dark:text-[#00ff88]">${s.type}</span> • ${s.teams}</p>
                            </div>
                        </div>
                        <div class="flex items-center gap-2">
                            ${liveMatches.length > 0 ? `
                                <span class="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-rose-500/20 text-rose-500 border border-rose-500/40 animate-pulse flex items-center gap-1">
                                    <span class="w-2 h-2 rounded-full bg-rose-500"></span> ${liveMatches.length} Live
                                </span>
                            ` : ''}
                            <span class="px-2.5 py-1 rounded-full text-xs font-mono font-bold ${s.status === 'Ongoing' ? 'bg-emerald-500/20 text-emerald-600 dark:text-[#00ff88] border border-emerald-500/40' : 'bg-slate-200 dark:bg-dark-800 text-slate-600 dark:text-gray-300'}">${s.status}</span>
                      <!-- Interactive Sub-Tabs -->
                    <div class="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/90 dark:bg-dark-900/90 rounded-xl border border-slate-200 dark:border-gray-800">
                        <button onclick="switchSeriesSubTab('${s.id}', 'all-matches')" id="btn-tab-${s.id}-all-matches" class="series-subtab-btn px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 bg-white dark:bg-dark-800 text-emerald-600 dark:text-[#00ff88] shadow-xs">
                            <i data-lucide="layers" class="w-3.5 h-3.5 text-amber-500"></i>
                            <span>All Fixtures</span>
                        </button>
                        <button onclick="switchSeriesSubTab('${s.id}', 'recent')" id="btn-tab-${s.id}-recent" class="series-subtab-btn px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 text-slate-600 dark:text-gray-300 hover:text-emerald-600">
                            <i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-500"></i>
                            <span>Completed (${recentMatches.length})</span>
                        </button>
                        <button onclick="switchSeriesSubTab('${s.id}', 'upcoming')" id="btn-tab-${s.id}-upcoming" class="series-subtab-btn px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 text-slate-600 dark:text-gray-300 hover:text-blue-500">
                            <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-500"></i>
                            <span>Upcoming (${upcomingMatches.length})</span>
                        </button>
                        ${hasStandings ? `
                            <button onclick="switchSeriesSubTab('${s.id}', 'standings')" id="btn-tab-${s.id}-standings" class="series-subtab-btn px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 text-slate-600 dark:text-gray-300 hover:text-emerald-600">
                                <i data-lucide="award" class="w-3.5 h-3.5"></i>
                                <span>Points Table</span>
                            </button>
                        ` : ''}
                        ${liveMatches.length > 0 ? `
                            <button onclick="switchSeriesSubTab('${s.id}', 'live')" id="btn-tab-${s.id}-live" class="series-subtab-btn px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 text-rose-500 hover:text-rose-600">
                                <span class="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                                <span>Live (${liveMatches.length})</span>
                            </button>
                        ` : ''}
                    </div>

                    <!-- Panel 1: Standings (Points Table) -->
                    ${hasStandings ? `
                        <div id="panel-${s.id}-standings" class="series-subpanel space-y-2 hidden">
                            <div class="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-gray-800">
                                <table class="w-full text-left text-xs border-collapse">
                                    <thead>
                                        <tr class="bg-slate-100/80 dark:bg-dark-900/80 border-b border-slate-200 dark:border-gray-800 text-slate-500 dark:text-gray-400 font-mono text-[11px] uppercase tracking-wider">
                                            <th class="py-2.5 px-3">#</th>
                                            <th class="py-2.5 px-3 min-w-[150px]">Team</th>
                                            <th class="py-2.5 px-2 text-right">P</th>
                                            <th class="py-2.5 px-2 text-right">W</th>
                                            <th class="py-2.5 px-2 text-right">L</th>
                                            ${s.standings[0]?.d !== undefined ? `<th class="py-2.5 px-2 text-right">D</th>` : ''}
                                            ${s.standings[0]?.nr !== undefined ? `<th class="py-2.5 px-2 text-right">NR</th>` : ''}
                                            ${s.standings[0]?.nrr !== undefined ? `<th class="py-2.5 px-2 text-right">NRR</th>` : ''}
                                            ${s.standings[0]?.pct !== undefined ? `<th class="py-2.5 px-2 text-right">PCT %</th>` : ''}
                                            <th class="py-2.5 px-3 text-right font-black text-slate-800 dark:text-white">PTS</th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-slate-100 dark:divide-gray-800/60">
                                        ${s.standings.map((st, idx) => `
                                            <tr class="hover:bg-slate-50 dark:hover:bg-dark-800/60 transition font-medium">
                                                <td class="py-2.5 px-3 font-mono font-bold ${idx < 3 ? 'text-amber-500 font-black' : 'text-slate-400'}">${st.rank || (idx + 1)}</td>
                                                <td class="py-2.5 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                                    ${st.logo ? `<img src="${st.logo}" alt="${st.team}" class="w-5 h-5 object-contain shrink-0" onerror="this.src='https://a.espncdn.com/i/teamlogos/cricket/500/6.png'"/>` : ''}
                                                    <span class="truncate">${st.team}</span>
                                                </td>
                                                <td class="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-gray-300 font-semibold">${st.p}</td>
                                                <td class="py-2.5 px-2 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">${st.w}</td>
                                                <td class="py-2.5 px-2 text-right font-mono text-rose-500 font-bold">${st.l}</td>
                                                ${st.d !== undefined ? `<td class="py-2.5 px-2 text-right font-mono text-slate-500">${st.d}</td>` : ''}
                                                ${st.nr !== undefined ? `<td class="py-2.5 px-2 text-right font-mono text-slate-500">${st.nr}</td>` : ''}
                                                ${st.nrr !== undefined ? `<td class="py-2.5 px-2 text-right font-mono font-bold text-slate-700 dark:text-gray-300">${st.nrr}</td>` : ''}
                                                ${st.pct !== undefined ? `<td class="py-2.5 px-2 text-right font-mono font-black text-emerald-600 dark:text-[#00ff88]">${st.pct}%</td>` : ''}
                                                <td class="py-2.5 px-3 text-right font-mono font-black text-sm text-emerald-700 dark:text-[#00ff88] drop-shadow-xs">${st.pts}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ` : ''}

                    <!-- Panel 2: Completed Matches (Results) -->
                    <div id="panel-${s.id}-recent" class="series-subpanel space-y-3 ${hasStandings ? 'hidden' : ''}">
                        <div class="flex items-center justify-between pb-1">
                            <h4 class="text-xs font-mono font-black uppercase text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                <i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-500"></i>
                                Completed Matches (Results)
                            </h4>
                            <span class="text-[10px] font-mono text-slate-400">${recentMatches.length} Matches</span>
                        </div>
                        ${recentMatches.length > 0 ? `
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                ${recentMatches.map(m => `
                                    <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-dark-900/70 border border-slate-200 dark:border-gray-800 space-y-2 hover:border-emerald-500/50 transition cursor-pointer shadow-xs" ${m.leagueId && m.id ? `onclick="selectMatch('${m.leagueId}', '${m.id}')"` : ''}>
                                        <div class="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                                            <span class="truncate">${m.match || 'Completed Match'}</span>
                                            <span class="shrink-0">${m.date || ''}</span>
                                        </div>
                                        <div class="space-y-1.5 text-xs">
                                            <div class="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                                                <span class="truncate">${m.team1}</span>
                                                <span class="font-mono text-emerald-600 dark:text-[#00ff88] shrink-0 font-black">${m.score1 || '-'}</span>
                                            </div>
                                            <div class="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                                                <span class="truncate">${m.team2}</span>
                                                <span class="font-mono text-slate-600 dark:text-gray-300 shrink-0 font-semibold">${m.score2 || '-'}</span>
                                            </div>
                                        </div>
                                        <div class="pt-2 border-t border-slate-200/70 dark:border-gray-800 flex items-center justify-between text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                            <span class="truncate flex items-center gap-1">
                                                <i data-lucide="check" class="w-3 h-3 text-emerald-500"></i>
                                                ${m.result}
                                            </span>
                                            ${m.leagueId && m.id ? `<span class="text-[10px] font-mono text-slate-400 hover:text-emerald-500 shrink-0">Scorecard →</span>` : ''}
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        ` : `
                            <div class="p-6 text-center text-slate-400 text-xs font-medium bg-slate-50 dark:bg-dark-900/40 rounded-xl">No completed matches recorded yet.</div>
                        `}
                    </div>

                    <!-- Panel 3: Upcoming Fixtures (Schedule) -->
                    <div id="panel-${s.id}-upcoming" class="series-subpanel space-y-3 hidden">
                        <div class="flex items-center justify-between pb-1">
                            <h4 class="text-xs font-mono font-black uppercase text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-500"></i>
                                Upcoming Fixtures (Schedule)
                            </h4>
                            <span class="text-[10px] font-mono text-slate-400">${upcomingMatches.length} Matches</span>
                        </div>
                        ${upcomingMatches.length > 0 ? `
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                ${upcomingMatches.map(m => `
                                    <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-dark-900/70 border border-slate-200 dark:border-gray-800 space-y-2.5 hover:border-blue-500/50 transition shadow-xs">
                                        <div class="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                                            <span class="truncate">${m.match || 'Fixture'}</span>
                                            <span class="px-2 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold text-[10px] shrink-0">${m.time || 'Upcoming'}</span>
                                        </div>
                                        <div class="flex items-center justify-between py-1 text-xs font-black text-slate-900 dark:text-white">
                                            <span class="truncate flex-1">${m.team1}</span>
                                            <span class="text-[10px] text-slate-400 font-mono px-2 shrink-0">VS</span>
                                            <span class="truncate flex-1 text-right">${m.team2}</span>
                                        </div>
                                        <div class="pt-2 border-t border-slate-200/70 dark:border-gray-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-gray-400">
                                            <span class="truncate flex items-center gap-1">
                                                <i data-lucide="map-pin" class="w-3 h-3 text-slate-400"></i>
                                                ${m.venue || ''}
                                            </span>
                                            ${m.rawDate ? `
                                                <span class="upcoming-countdown-badge px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-black font-mono text-[10px] tracking-tight flex items-center gap-1 shrink-0" data-match-date="${m.rawDate}">
                                                    <svg class="w-3 h-3 text-amber-500 animate-spin-reverse shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                                                        <circle cx="12" cy="12" r="10" stroke-dasharray="60" stroke-dashoffset="15"></circle>
                                                        <polyline points="12 6 12 12 8 14"></polyline>
                                                    </svg>
                                                    <span class="countdown-timer-text">${computeAnticlockwiseCountdown(m.rawDate).text}</span>
                                                </span>
                                            ` : `<span class="font-mono text-[10px] font-bold text-slate-700 dark:text-gray-300 shrink-0">${m.date || ''}</span>`}
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        ` : `
                            <div class="p-6 text-center text-slate-400 text-xs font-medium bg-slate-50 dark:bg-dark-900/40 rounded-xl">No upcoming fixtures scheduled.</div>
                        `}
                    </div>

                    <!-- Panel 4: Live Matches (if any) -->
                    ${liveMatches.length > 0 ? `
                        <div id="panel-${s.id}-live" class="series-subpanel space-y-3 hidden">
                            <div class="flex items-center justify-between pb-1">
                                <h4 class="text-xs font-mono font-black uppercase text-rose-500 flex items-center gap-1.5">
                                    <span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
                                    Ongoing Live Matches
                                </h4>
                                <span class="text-[10px] font-mono text-rose-500 font-bold">${liveMatches.length} Live Now</span>
                            </div>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                ${liveMatches.map(m => `
                                    <div class="p-3.5 rounded-xl bg-rose-500/5 dark:bg-rose-950/20 border border-rose-500/30 space-y-2.5 hover:border-rose-500/60 transition cursor-pointer shadow-xs" onclick="selectMatch('${m.leagueId}', '${m.id}')">
                                        <div class="flex items-center justify-between text-[11px] text-rose-600 dark:text-rose-400 font-mono">
                                            <span class="truncate">${m.description || m.location}</span>
                                            <span class="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black">● LIVE</span>
                                        </div>
                                        <div class="space-y-1.5 text-xs">
                                            ${(m.competitors || []).map(c => `
                                                <div class="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                                                    <span class="truncate">${c.name}</span>
                                                    <span class="font-mono text-emerald-600 dark:text-[#00ff88] font-black">${c.score || ''}</span>
                                                </div>
                                            `).join('')}
                                        </div>
                                        <div class="pt-2 border-t border-rose-200 dark:border-rose-900/50 flex items-center justify-between text-[11px] text-rose-600 dark:text-rose-300 font-bold">
                                            <span class="truncate">${m.statusDetail || 'In Progress'}</span>
                                            <span class="text-xs text-[#059669] dark:text-[#00ff88] font-mono">Watch Live →</span>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    ` : ''}

                    <!-- Panel 5: All Matches (Completed + Upcoming Fixtures) -->
                    <div id="panel-${s.id}-all-matches" class="series-subpanel space-y-5 block">
                        ${liveMatches.length > 0 ? `
                            <div class="space-y-2">
                                <h5 class="text-xs font-mono font-black uppercase text-rose-500 flex items-center gap-1.5">
                                    <span class="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span> Live Now
                                </h5>
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                    ${liveMatches.map(m => `
                                        <div class="p-3 rounded-xl bg-rose-500/5 border border-rose-500/30 text-xs font-bold cursor-pointer" onclick="selectMatch('${m.leagueId}', '${m.id}')">
                                            <div class="text-[10px] text-rose-600 font-mono">${m.description || 'Live Match'}</div>
                                            <div class="py-1">${(m.competitors || []).map(c => `${c.name}: ${c.score || '-'}`).join(' vs ')}</div>
                                            <div class="text-[10px] text-emerald-600">${m.statusDetail || 'LIVE'} • Watch →</div>
                                        </div>
                                    `).join('')}
                                </div>
                            </div>
                        ` : ''}

                        <!-- Completed Matches Section -->
                        <div class="space-y-2">
                            <h5 class="text-xs font-mono font-black uppercase text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                                <i data-lucide="check-circle" class="w-3.5 h-3.5 text-emerald-500"></i> Completed Matches (Results)
                            </h5>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                ${recentMatches.slice(0, 4).map(m => `
                                    <div class="p-3 rounded-xl bg-slate-50 dark:bg-dark-900/60 border border-slate-200 dark:border-gray-800 text-xs space-y-1">
                                        <div class="flex justify-between text-[10px] text-slate-400 font-mono"><span>${m.match || ''}</span><span>${m.date || ''}</span></div>
                                        <div class="flex justify-between font-bold"><span>${m.team1}</span><span class="font-mono text-emerald-600 dark:text-[#00ff88]">${m.score1 || '-'}</span></div>
                                        <div class="flex justify-between font-bold"><span>${m.team2}</span><span>${m.score2 || '-'}</span></div>
                                        <div class="text-[10px] text-emerald-600 font-semibold pt-1 border-t border-slate-100 dark:border-gray-800">${m.result}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>

                        <!-- Upcoming Fixtures Section -->
                        <div class="space-y-2">
                            <h5 class="text-xs font-mono font-black uppercase text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                                <i data-lucide="calendar" class="w-3.5 h-3.5 text-blue-500"></i> Upcoming Fixtures (Schedule)
                            </h5>
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                ${upcomingMatches.slice(0, 4).map(m => `
                                    <div class="p-3 rounded-xl bg-slate-50 dark:bg-dark-900/60 border border-slate-200 dark:border-gray-800 text-xs space-y-1">
                                        <div class="flex justify-between text-[10px] text-slate-400 font-mono"><span>${m.match || ''}</span><span class="text-blue-500 font-bold">${m.time || ''}</span></div>
                                        <div class="font-black py-0.5">${m.team1} vs ${m.team2}</div>
                                        <div class="text-[10px] text-slate-500">${m.venue || ''} • ${m.date || ''}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        safeCreateIcons();
    } catch (e) {
        if (container) container.innerHTML = `<div class="p-8 text-center text-rose-500 text-xs">Error: ${e.message}</div>`;
    }
}

window.switchSeriesSubTab = function(seriesId, tabName) {
    const card = document.getElementById(`series-card-${seriesId}`);
    if (!card) return;

    // Hide all subpanels in this card
    card.querySelectorAll('.series-subpanel').forEach(p => p.classList.add('hidden'));

    // Show target subpanel
    const targetPanel = document.getElementById(`panel-${seriesId}-${tabName}`);
    if (targetPanel) targetPanel.classList.remove('hidden');

    // Update buttons
    card.querySelectorAll('.series-subtab-btn').forEach(btn => {
        btn.classList.remove('bg-white', 'dark:bg-dark-800', 'text-emerald-600', 'dark:text-[#00ff88]', 'shadow-xs');
        btn.classList.add('text-slate-600', 'dark:text-gray-300');
    });
    const activeBtn = document.getElementById(`btn-tab-${seriesId}-${tabName}`);
    if (activeBtn) {
        activeBtn.classList.remove('text-slate-600', 'dark:text-gray-300');
        activeBtn.classList.add('bg-white', 'dark:bg-dark-800', 'text-emerald-600', 'dark:text-[#00ff88]', 'shadow-xs');
    }

    safeCreateIcons();
};

// -------------------------------------------------------------
// Teams Directory Hub
// -------------------------------------------------------------

async function fetchTeams() {
    const container = document.getElementById('teams-grid-container');
    if (!container) return;

    try {
        const resp = await fetch('/api/teams');
        if (!resp.ok) throw new Error('Could not fetch teams');
        const data = await resp.json();
        appState.teamsList = data.teams || [];
        renderTeamsDirectory();
    } catch (e) {
        if (container) container.innerHTML = `<div class="col-span-full text-center py-8 text-rose-500 text-xs">Error: ${e.message}</div>`;
    }
}

function filterTeamsDirectory(query = '') {
    renderTeamsDirectory(query);
}

function renderTeamsDirectory(query = '') {
    const container = document.getElementById('teams-grid-container');
    if (!container) return;

    const q = String(query || '').toLowerCase().trim();
    const teams = (appState.teamsList || []).filter(t => {
        if (!q) return true;
        return t.name.toLowerCase().includes(q) || t.abbr.toLowerCase().includes(q) || (t.captain && t.captain.toLowerCase().includes(q));
    });

    if (teams.length === 0) {
        container.innerHTML = `<div class="col-span-full text-center py-12 text-slate-400 text-xs font-medium">No teams found matching "${query}".</div>`;
        return;
    }

    container.innerHTML = teams.map(t => `
        <div class="hud-glass-panel rounded-2xl p-4 border border-slate-200/80 dark:border-emerald-500/20 shadow-md hover:border-[#00ff88]/50 hover:shadow-[0_0_15px_rgba(0,255,136,0.2)] transition space-y-3 group">
            <div class="flex items-center space-x-3">
                <img src="${t.logo}" alt="${t.name}" class="w-12 h-12 rounded-xl object-contain bg-white dark:bg-dark-800 p-1 border border-slate-200 dark:border-gray-700 shadow-sm shrink-0" onerror="this.src='https://a.espncdn.com/i/teamlogos/cricket/500/6.png'"/>
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                        <h4 class="text-base font-black text-slate-900 dark:text-white group-hover:text-[#00ff88] transition truncate">${t.name}</h4>
                        <span class="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-700 dark:text-[#00ff88] text-[9px] font-mono font-bold">${t.abbr}</span>
                    </div>
                    <p class="text-[11px] text-slate-500 dark:text-gray-400 truncate">Cap: <span class="font-semibold text-slate-700 dark:text-gray-200">${t.captain || 'N/A'}</span></p>
                </div>
            </div>

            <div class="grid grid-cols-3 gap-1.5 text-center bg-slate-50 dark:bg-dark-800/60 p-2 rounded-xl border border-slate-100 dark:border-gray-800 text-[10px] font-mono">
                <div>
                    <span class="text-slate-400 block text-[9px]">TEST</span>
                    <span class="font-bold text-slate-800 dark:text-white">#${t.testRank || '-'}</span>
                </div>
                <div>
                    <span class="text-slate-400 block text-[9px]">ODI</span>
                    <span class="font-bold text-emerald-600 dark:text-[#00ff88]">#${t.odiRank || '-'}</span>
                </div>
                <div>
                    <span class="text-slate-400 block text-[9px]">T20I</span>
                    <span class="font-bold text-amber-500">#${t.t20Rank || '-'}</span>
                </div>
            </div>

            <div class="pt-2 border-t border-slate-100 dark:border-gray-800 flex items-center justify-between text-xs">
                <span class="text-[10px] text-slate-400 truncate">Coach: ${t.coach || 'N/A'}</span>
                <a href="https://www.espncricinfo.com/team/${t.name.toLowerCase().replace(/ /g, '-')}-${t.id}" target="_blank" rel="noopener" class="text-xs font-bold text-emerald-600 dark:text-[#00ff88] hover:underline flex items-center gap-1">
                    <span>ESPN Page</span>
                    <i data-lucide="external-link" class="w-3 h-3"></i>
                </a>
            </div>
        </div>
    `).join('');

    safeCreateIcons();
}

// -------------------------------------------------------------
// Official ICC Rankings Center
// -------------------------------------------------------------

async function fetchRankings() {
    const container = document.getElementById('rankings-table-container');
    if (!container) return;

    try {
        const resp = await fetch('/api/rankings');
        if (!resp.ok) throw new Error('Could not fetch rankings');
        const data = await resp.json();
        appState.rankingsData = data;
        renderRankingsTable();
    } catch (e) {
        if (container) container.innerHTML = `<div class="p-8 text-center text-rose-500 text-xs">Error: ${e.message}</div>`;
    }
}

function switchRankingFormat(fmt) {
    appState.activeRankFormat = fmt;
    document.querySelectorAll('.rank-fmt-btn').forEach(b => {
        const f = b.getAttribute('data-fmt');
        if (f === fmt) {
            b.className = 'rank-fmt-btn px-3 py-1 rounded-lg text-xs font-bold bg-[#059669] text-white shadow-xs';
        } else {
            b.className = 'rank-fmt-btn px-3 py-1 rounded-lg text-xs font-bold text-slate-600 dark:text-gray-400 hover:text-[#059669]';
        }
    });
    renderRankingsTable();
}

function switchRankingCategory(cat) {
    appState.activeRankCategory = cat;
    document.querySelectorAll('.rank-cat-btn').forEach(b => {
        const c = b.getAttribute('data-rcat');
        if (c === cat) {
            b.className = 'rank-cat-btn px-3 py-1 rounded-lg text-xs font-bold bg-[#059669] text-white shadow-xs';
        } else {
            b.className = 'rank-cat-btn px-3 py-1 rounded-lg text-xs font-bold text-slate-600 dark:text-gray-400 hover:text-[#059669]';
        }
    });
    renderRankingsTable();
}

function renderRankingsTable() {
    const container = document.getElementById('rankings-table-container');
    if (!container || !appState.rankingsData) return;

    const fmt = appState.activeRankFormat || 'test';
    const cat = appState.activeRankCategory || 'teams';
    const dataSection = appState.rankingsData[cat] ? appState.rankingsData[cat][fmt] : null;

    if (!dataSection || dataSection.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400 text-xs font-medium">No rankings data available for ${fmt.toUpperCase()} ${cat}.</div>`;
        return;
    }

    if (cat === 'teams') {
        container.innerHTML = `
            <table class="w-full text-left text-xs border-collapse">
                <thead>
                    <tr class="border-b border-slate-200 dark:border-gray-800 text-slate-400 font-mono text-[10px] uppercase">
                        <th class="py-2.5 px-3">Rank</th>
                        <th class="py-2.5 px-3">Team</th>
                        <th class="py-2.5 px-2 text-right">Matches</th>
                        <th class="py-2.5 px-2 text-right">Points</th>
                        <th class="py-2.5 px-3 text-right">Rating</th>
                    </tr>
                </thead>
                <tbody>
                    ${dataSection.map((t, idx) => `
                        <tr class="border-b border-slate-100 dark:border-gray-800/50 hover:bg-slate-50 dark:hover:bg-dark-800/60 transition">
                            <td class="py-2.5 px-3 font-mono font-bold">
                                ${t.rank === 1 ? '<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-[0_0_8px_rgba(251,191,36,0.6)]">1</span>' :
                                  t.rank === 2 ? '<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-300 text-slate-950 text-xs font-black">2</span>' :
                                  t.rank === 3 ? '<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-700 text-white text-xs font-black">3</span>' :
                                  `<span class="text-slate-500 ml-2 font-mono">#${t.rank}</span>`}
                            </td>
                            <td class="py-2.5 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
                                <img src="${t.logo}" alt="${t.team}" class="w-6 h-6 object-contain rounded" onerror="this.src='https://a.espncdn.com/i/teamlogos/cricket/500/6.png'"/>
                                <span>${t.team}</span>
                            </td>
                            <td class="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-gray-300">${t.matches}</td>
                            <td class="py-2.5 px-2 text-right font-mono text-slate-700 dark:text-gray-300">${t.points}</td>
                            <td class="py-2.5 px-3 text-right font-mono font-black text-emerald-600 dark:text-[#00ff88] text-sm">${t.rating}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    } else {
        // Batters or Bowlers table
        container.innerHTML = `
            <table class="w-full text-left text-xs border-collapse">
                <thead>
                    <tr class="border-b border-slate-200 dark:border-gray-800 text-slate-400 font-mono text-[10px] uppercase">
                        <th class="py-2.5 px-3">Rank</th>
                        <th class="py-2.5 px-3">Player</th>
                        <th class="py-2.5 px-2 text-left">Team</th>
                        <th class="py-2.5 px-3 text-right">Rating</th>
                        <th class="py-2.5 px-3 text-right">Action</th>
                    </tr>
                </thead>
                <tbody>
                    ${dataSection.map((p, idx) => `
                        <tr class="border-b border-slate-100 dark:border-gray-800/50 hover:bg-slate-50 dark:hover:bg-dark-800/60 transition">
                            <td class="py-2.5 px-3 font-mono font-bold">
                                ${p.rank === 1 ? '<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-[0_0_8px_rgba(251,191,36,0.6)]">1</span>' :
                                  p.rank === 2 ? '<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-300 text-slate-950 text-xs font-black">2</span>' :
                                  p.rank === 3 ? '<span class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-amber-700 text-white text-xs font-black">3</span>' :
                                  `<span class="text-slate-500 ml-2 font-mono">#${p.rank}</span>`}
                            </td>
                            <td class="py-2.5 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <img src="https://a.espncdn.com/i/headshots/cricket/players/full/${p.id}.png" alt="${p.player}" class="w-6 h-6 rounded-full object-cover object-top bg-slate-200 dark:bg-dark-700 shrink-0" onerror="this.src='https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png'"/>
                                <span class="hover:text-[#00ff88] cursor-pointer" onclick="openEspnPlayerPage('${p.id}', '${p.player}')">${p.player}</span>
                            </td>
                            <td class="py-2.5 px-2 font-mono font-bold text-emerald-700 dark:text-emerald-300">${p.team}</td>
                            <td class="py-2.5 px-3 text-right font-mono font-black text-emerald-600 dark:text-[#00ff88] text-sm">${p.rating}</td>
                            <td class="py-2.5 px-3 text-right">
                                <button onclick="openEspnPlayerPage('${p.id}', '${p.player}')" class="px-2.5 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-[#00ff88] text-[11px] font-bold transition">
                                    ESPN Profile
                                </button>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }

    safeCreateIcons();
}

// -------------------------------------------------------------
// PWA Service Worker Registration
// -------------------------------------------------------------

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/static/sw.js')
            .then(reg => console.log('ServiceWorker registered:', reg.scope))
            .catch(err => console.log('ServiceWorker registration skipped:', err));
    });
}

// -------------------------------------------------------------
// REAL-TIME VISITOR TRACKER & HIT ANALYTICS ENGINE
// -------------------------------------------------------------
function getOrCreateVisitorId() {
    let vid = localStorage.getItem('sports_dynasty_vid');
    if (!vid) {
        vid = 'v_' + Math.random().toString(36).substring(2, 12) + '_' + Date.now().toString(36);
        localStorage.setItem('sports_dynasty_vid', vid);
    }
    return vid;
}

async function updateVisitorAnalytics(isHeartbeat = false) {
    try {
        const vid = getOrCreateVisitorId();
        const clientMax = localStorage.getItem('dynasty_max_visits') || '1450';
        
        const res = await fetch('/api/analytics/track', {
            method: 'POST',
            headers: {
                'x-visitor-id': vid,
                'x-client-max': clientMax,
                'x-heartbeat': isHeartbeat ? '1' : '0',
                'Content-Type': 'application/json'
            }
        });
        if (res.ok) {
            const data = await res.json();
            const totalEl = document.getElementById('stat-total-visits');
            const totalFooterEl = document.getElementById('stat-total-visits-footer');
            const onlineEl = document.getElementById('stat-online-now');
            const onlineFooterEl = document.getElementById('stat-online-now-footer');
            
            const totalNum = Number(data.total_visits || 1450);
            localStorage.setItem('dynasty_max_visits', String(totalNum));
            
            const formattedTotal = totalNum.toLocaleString();
            const onlineCount = data.active_online || 1;
            
            if (totalEl) {
                totalEl.textContent = formattedTotal;
            }
            if (totalFooterEl) {
                totalFooterEl.textContent = formattedTotal;
            }
            if (onlineEl) {
                onlineEl.textContent = onlineCount;
            }
            if (onlineFooterEl) {
                onlineFooterEl.textContent = onlineCount;
            }
        }
    } catch (e) {
        console.warn('Analytics tracking error:', e);
    }
}

// -------------------------------------------------------------
// DEVICE VIEWPORT SWITCHER (Auto, Desktop Arena, Mobile Stream)
// -------------------------------------------------------------
function setDeviceLayout(mode) {
    const validModes = ['auto', 'desktop', 'mobile'];
    if (!validModes.includes(mode)) mode = 'auto';
    
    localStorage.setItem('sports_dynasty_device_layout', mode);
    
    const body = document.body;
    body.classList.remove('layout-mode-auto', 'layout-mode-desktop', 'layout-mode-mobile');
    body.classList.add(`layout-mode-${mode}`);
    
    // Update button active states
    ['auto', 'desktop', 'mobile'].forEach(m => {
        const btn = document.getElementById(`btn-view-${m}`);
        if (btn) {
            if (m === mode) {
                btn.className = 'device-layout-btn px-2 py-1 text-[11px] font-bold rounded transition text-black bg-[#00ff88] shadow-sm flex items-center space-x-1';
            } else {
                btn.className = 'device-layout-btn px-2 py-1 text-[11px] font-semibold rounded transition text-white/70 hover:text-white flex items-center space-x-1';
            }
        }
    });
    
    // Adjust meta viewport tag
    const metaViewport = document.querySelector('meta[name="viewport"]');
    if (metaViewport) {
        if (mode === 'desktop') {
            metaViewport.setAttribute('content', 'width=1280, initial-scale=0.3, user-scalable=yes');
        } else {
            metaViewport.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=5.0');
        }
    }
    
    safeCreateIcons();
}

function initDeviceLayout() {
    const savedMode = localStorage.getItem('sports_dynasty_device_layout') || 'auto';
    setDeviceLayout(savedMode);
}

// -------------------------------------------------------------
// GOOGLE ADSENSE COMPLIANCE & LEGAL MODALS
// -------------------------------------------------------------
const policyContents = {
    privacy: {
        title: "Privacy Policy",
        body: `
            <p><strong>Effective Date:</strong> January 2026</p>
            <p>Welcome to <strong>Sports Dynasty</strong> (accessible at <a href="https://sportsdynasty.in" class="text-emerald-500 underline">sportsdynasty.in</a>). We value your privacy and are committed to protecting personal information.</p>
            <h4 class="font-bold text-slate-800 dark:text-white mt-2">1. Information We Collect</h4>
            <p>Sports Dynasty does not require user registration to view live cricket scorecards, news, or rankings. We may automatically log non-personally identifiable diagnostic data including IP address, browser type, and anonymous interaction metrics for analytics and server optimization.</p>
            <h4 class="font-bold text-slate-800 dark:text-white mt-2">2. Google AdSense & Cookies</h4>
            <p>We use third-party advertising vendors such as Google AdSense to serve ads when you visit our website. Google uses cookies (including the DoubleClick cookie) to serve ads based on prior visits to this website or other sites on the Internet.</p>
            <p>Users may opt out of personalized advertising by visiting <a href="https://www.google.com/settings/ads" target="_blank" class="text-emerald-500 underline">Google Ads Settings</a>.</p>
            <h4 class="font-bold text-slate-800 dark:text-white mt-2">3. Contact Us</h4>
            <p>If you have questions regarding this Privacy Policy, contact us at <strong>support@sportsdynasty.in</strong>.</p>
        `
    },
    terms: {
        title: "Terms of Service",
        body: `
            <p><strong>1. Acceptance of Terms:</strong> By accessing Sports Dynasty (sportsdynasty.in), you agree to comply with all applicable laws and terms.</p>
            <p><strong>2. Fair Use & Cricket Data:</strong> All real-time scorecards, fixtures, and standings are aggregated for fan informational, non-commercial, and sports journalism purposes.</p>
            <p><strong>3. Intellectual Property:</strong> Cricket team names and tournament marks are trademarks of their respective boards (e.g. BCCI, ICC, ECB, CA).</p>
        `
    },
    about: {
        title: "About Sports Dynasty",
        body: `
            <p><strong>Sports Dynasty</strong> is an ultra-fast, real-time cricket intelligence and live score platform designed for cricket enthusiasts across India and globally.</p>
            <p>Our mission is to deliver ball-by-ball scorecards, interactive stadium pitch maps, worm charts, wagon wheels, ICC team rankings, and breaking cricket headlines with zero latency and high visual fidelity.</p>
        `
    },
    contact: {
        title: "Contact & Editorial Support",
        body: `
            <p>Have editorial feedback, partnership inquiries, or advertising questions?</p>
            <div class="p-3 bg-slate-100 dark:bg-dark-800 rounded-lg space-y-1">
                <p>📧 <strong>Email:</strong> support@sportsdynasty.in</p>
                <p>🌐 <strong>Website:</strong> https://sportsdynasty.in</p>
                <p>📍 <strong>Platform:</strong> Sports Dynasty Digital Cricket Network</p>
            </div>
        `
    }
};

function openPolicyModal(type) {
    const data = policyContents[type] || policyContents.privacy;
    const modal = document.getElementById('policy-modal');
    const titleEl = document.getElementById('policy-title-text');
    const bodyEl = document.getElementById('policy-modal-body');
    
    if (titleEl) titleEl.textContent = data.title;
    if (bodyEl) bodyEl.innerHTML = data.body;
    
    if (modal) {
        modal.classList.remove('hidden');
        setTimeout(() => modal.classList.remove('opacity-0'), 10);
    }
    safeCreateIcons();
}

function closePolicyModal() {
    const modal = document.getElementById('policy-modal');
    if (modal) {
        modal.classList.add('opacity-0');
        setTimeout(() => modal.classList.add('hidden'), 300);
    }
}

// -------------------------------------------------------------
// UNIVERSAL PWA APP INSTALL PROMPT ENGINE (For All Visitors)
// -------------------------------------------------------------
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    
    // Show header install button
    const installBtn = document.getElementById('pwa-install-btn');
    if (installBtn) installBtn.classList.remove('hidden');
    
    // Show floating banner after 2.5s if not dismissed in this session
    if (!sessionStorage.getItem('sports_dynasty_pwa_dismissed')) {
        setTimeout(() => {
            const banner = document.getElementById('pwa-floating-banner');
            if (banner) {
                banner.classList.remove('translate-y-28', 'opacity-0');
            }
        }, 2500);
    }
});

function triggerPwaInstall() {
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (isIos) {
        const iosModal = document.getElementById('ios-install-modal');
        if (iosModal) {
            iosModal.classList.remove('hidden');
            setTimeout(() => iosModal.classList.remove('opacity-0'), 10);
            safeCreateIcons();
        }
        return;
    }
    
    if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then((choiceResult) => {
            if (choiceResult.outcome === 'accepted') {
                console.log('User installed the Sports Dynasty PWA app!');
                dismissPwaBanner();
            }
            deferredPrompt = null;
        });
    } else {
        alert("To install Sports Dynasty:\n\n1. Tap your browser menu (3 dots).\n2. Tap 'Install app' or 'Add to Home screen'.");
    }
}

function dismissPwaBanner() {
    sessionStorage.setItem('sports_dynasty_pwa_dismissed', 'true');
    const banner = document.getElementById('pwa-floating-banner');
    if (banner) {
        banner.classList.add('translate-y-28', 'opacity-0');
    }
}

function closeIosInstallModal() {
    const iosModal = document.getElementById('ios-install-modal');
    if (iosModal) {
        iosModal.classList.add('opacity-0');
        setTimeout(() => iosModal.classList.add('hidden'), 300);
    }
}

// Auto-show floating install prompt for mobile visitors after 3 seconds
setTimeout(() => {
    if (!sessionStorage.getItem('sports_dynasty_pwa_dismissed') && window.innerWidth < 768) {
        const banner = document.getElementById('pwa-floating-banner');
        if (banner) {
            banner.classList.remove('translate-y-28', 'opacity-0');
            safeCreateIcons();
        }
    }
}, 3000);

// Initialize analytics and device view on startup
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        initDeviceLayout();
        updateVisitorAnalytics(false);
        setInterval(() => updateVisitorAnalytics(true), 15000);
    });
} else {
    initDeviceLayout();
    updateVisitorAnalytics(false);
    setInterval(() => updateVisitorAnalytics(true), 15000);
}
