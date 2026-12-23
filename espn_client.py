import time
import math
import re
import html
import json
import logging
import requests
import urllib3
from typing import Dict, List, Any, Optional, Set
from bs4 import BeautifulSoup
from concurrent.futures import ThreadPoolExecutor

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)
logger = logging.getLogger(__name__)


def clean_player_name(raw: str) -> str:
    s = re.sub(r'\(.*?\)', '', str(raw)).strip()
    s = s.replace('*', '').strip()
    if len(s) > 4 and s[:len(s)//2].strip() == s[len(s)//2:].strip():
        return s[:len(s)//2].strip()
    m = re.match(r'^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)', s)
    if m:
        return m.group(1).strip()
    return s


def extract_safe_logo(obj: Any, fallback_id: Any = None) -> str:
    """Safely extract a team logo URL even when ESPN returns None or [None] in logos."""
    if isinstance(obj, dict):
        direct = obj.get("logo")
        if isinstance(direct, str) and direct.strip():
            return direct.strip()
        logos = obj.get("logos")
        if isinstance(logos, list):
            for entry in logos:
                if isinstance(entry, dict) and entry.get("href"):
                    return str(entry["href"]).strip()
    if fallback_id:
        return f"https://a.espncdn.com/i/teamlogos/cricket/500/{fallback_id}.png"
    return ""

def parse_runs_and_wickets(inn_dict: Dict[str, Any]) -> tuple[int, int]:
    if not inn_dict:
        return 0, 0
    tot = str(inn_dict.get("total", "") or inn_dict.get("runs", "") or "0")
    r_m = re.search(r'^(\d+)', tot)
    runs = int(r_m.group(1)) if r_m else 0

    w = 0
    if "/10" in tot or "-10" in tot or "10 wkts" in tot.lower():
        w = 10
    elif "/" in tot or "-" in tot:
        w_m = re.search(r'[-/](\d+)', tot)
        if w_m:
            w = int(w_m.group(1))
    return runs, w


STOP_WORDS = {
    "zone", "team", "club", "cricket", "mens", "womens", "men", "women", "xi", "the", "and",
    "npl", "ipl", "bbl", "psl", "cpl", "bpl", "csa", "t20", "odi", "test", "fc", "cup",
    "trophy", "league", "premier", "tour", "series", "division", "shield", "championship",
    "international", "national", "state", "u19", "under19", "under", "youth"
}

GENERIC_NICKNAMES = {
    "kings", "royals", "warriors", "titans", "stars", "lions", "riders", "super", "giants",
    "knights", "challengers", "sixers", "strikers", "sunrisers", "capitals", "heat", "scorchers"
}

TEAM_ALIAS_MAP: Dict[str, List[str]] = {
    # Duleep Trophy / Indian Domestic Zones
    "north east zone": ["north east zone", "nezone", "north-east-zone", "northeast-zone", "north-east", "northeast", "ne"],
    "north zone": ["north zone", "nzone", "north-zone", "north"],
    "south zone": ["south zone", "szone", "south-zone", "south"],
    "east zone": ["east zone", "ezone", "east-zone", "east"],
    "west zone": ["west zone", "wzone", "west-zone", "west"],
    "central zone": ["central zone", "czone", "central-zone", "central"],
    # County
    "middlesex": ["middlesex", "mdx", "midd"],
    "northamptonshire": ["northamptonshire", "nhnts", "northants", "nhts"],
    "warwickshire": ["warwickshire", "warks", "warw"],
    "nottinghamshire": ["nottinghamshire", "notts", "nott"],
    "gloucestershire": ["gloucestershire", "gloucs", "glouc", "glou"],
    "worcestershire": ["worcestershire", "worcs", "worc", "wor"],
    "derbyshire": ["derbyshire", "derby", "derb"],
    "yorkshire": ["yorkshire", "yorks", "york"],
    "hampshire": ["hampshire", "hants", "ham"],
    "somerset": ["somerset", "som"],
    "essex": ["essex", "ess"],
    "sussex": ["sussex", "sus"],
    "lancashire": ["lancashire", "lancs", "lanc"],
    "leicestershire": ["leicestershire", "leic"],
    "glamorgan": ["glamorgan", "glam"],
    "durham": ["durham", "dur"],
    "surrey": ["surrey", "sur"],
    "kent": ["kent"],
    "india": ["india", "ind"],
    "pakistan": ["pakistan", "pak"],
    "australia": ["australia", "aus"],
    "england": ["england", "eng"],
    "bangladesh": ["bangladesh", "ban"],
    "sri lanka": ["sri lanka", "sl", "srilanka"],
    "south africa": ["south africa", "rsa", "sa"],
    "new zealand": ["new zealand", "nz"],
    "west indies": ["west indies", "wi"],
    "afghanistan": ["afghanistan", "afg"],
    "zimbabwe": ["zimbabwe", "zim"],
    "ireland": ["ireland", "ire"],
    "scotland": ["scotland", "sco"],
    "netherlands": ["netherlands", "ned"],
}

def clean_team_core(name: str):
    n = re.sub(r'\s*\([^)]*\)', '', str(name or '')).lower().strip()
    tokens = [w for w in re.split(r'[^a-z0-9]+', n) if w]
    core = [w for w in tokens if w not in STOP_WORDS and w not in GENERIC_NICKNAMES]
    return n, tokens, core

def get_team_aliases(team_name: str, abbr: str = "") -> List[str]:
    name_clean = re.sub(r'\s*\([^)]*\)', '', str(team_name or '')).strip()
    t_clean = re.sub(r'[^a-z0-9\s]', '', name_clean.lower()).strip()
    raw_clean = re.sub(r'[^a-z0-9\s]', '', str(team_name).lower()).strip()
    aliases = [t_clean, raw_clean]
    if abbr:
        ab_c = re.sub(r'[^a-z0-9]', '', str(abbr).lower()).strip()
        if ab_c and len(ab_c) >= 2 and ab_c not in STOP_WORDS and ab_c not in GENERIC_NICKNAMES:
            aliases.append(ab_c)

    matched_map = False
    for k in sorted(TEAM_ALIAS_MAP.keys(), key=lambda x: -len(x)):
        if k == t_clean or f" {k} " in f" {t_clean} ":
            aliases.extend(TEAM_ALIAS_MAP[k])
            matched_map = True
            break

    words = [w for w in t_clean.split() if w not in STOP_WORDS and w not in GENERIC_NICKNAMES]
    if len(words) >= 2:
        aliases.append("-".join(words))
        aliases.append(f"{words[0][0]}{words[1]}")
        aliases.append("".join(w[0] for w in words))
        if "zone" in t_clean:
            acro = "".join(w[0] for w in words) + "zone"
            aliases.append(acro)
    for word in words:
        if len(word) >= 4 and word not in STOP_WORDS and word not in GENERIC_NICKNAMES:
            aliases.append(word)
        if len(word) >= 5:
            aliases.append(word[:5])

    return list(set(a for a in aliases if a and a not in STOP_WORDS and a not in GENERIC_NICKNAMES))

def is_team_match(team1: str, team2: str, abbr1: str = "", abbr2: str = "") -> bool:
    if not team1 or not team2:
        return False
    n1, tok1, core1 = clean_team_core(team1)
    n2, tok2, core2 = clean_team_core(team2)
    c1 = re.sub(r'[^a-z0-9]', '', n1)
    c2 = re.sub(r'[^a-z0-9]', '', n2)
    if c1 and c2 and c1 == c2:
        return True

    for ab, tok_other, c_other in [(abbr1, tok2, c2), (abbr2, tok1, c1)]:
        ab_clean = ab.lower().strip()
        if ab_clean and len(ab_clean) >= 2 and ab_clean not in STOP_WORDS and ab_clean not in GENERIC_NICKNAMES:
            if ab_clean in tok_other or ab_clean == c_other:
                return True

    a1_list = get_team_aliases(team1, abbr1)
    for a in a1_list:
        a_clean = re.sub(r'[^a-z0-9]', '', a.lower())
        if a_clean == c2:
            return True
        if len(a) > 4 and re.search(rf'\b{re.escape(a)}\b', n2):
            return True

    if len(c1) >= 4 and re.search(rf'\b{re.escape(n1)}\b', n2):
        if not core1 or any(w in tok2 for w in core1):
            return True
    if len(c2) >= 4 and re.search(rf'\b{re.escape(n2)}\b', n1):
        if not core2 or any(w in tok1 for w in core2):
            return True

    if core1 and all(tok in tok2 for tok in core1):
        return True
    if core2 and all(tok in tok1 for tok in core2):
        return True

    return False


def compute_lead_trail_summary(
    innings_data: Dict[str, Any],
    raw_summary: str = "",
    session_text: str = "",
    match_state: str = "",
    status_detail: str = "",
    competitors: List[Dict[str, Any]] = None
) -> str:
    """Compute lead, trail, target, or completed match result summary accurately."""
    clean_raw = str(raw_summary or "").strip()
    clean_detail = str(status_detail or "").strip()
    state_str = str(match_state or "").strip().lower()

    # 1. Check if match is COMPLETED / FINISHED (Never show lead/trail when finished)
    is_finished = (
        state_str in ["post", "final", "completed"] or
        any(k in clean_raw.lower() for k in ["won by", "drawn", "abandoned", "no result", "tied", "match tie", "rain stops play"]) or
        any(k in clean_detail.lower() for k in ["won by", "drawn", "abandoned", "no result", "tied", "match tie", "rain stops play"])
    )

    if is_finished:
        if clean_raw and not any(k in clean_raw.lower() for k in ["live", "scheduled", "final"]):
            return clean_raw
        if any(k in clean_raw.lower() for k in ["won by", "drawn", "abandoned", "no result", "tied"]):
            return clean_raw
        if any(k in clean_detail.lower() for k in ["won by", "drawn", "abandoned", "no result", "tied"]):
            return clean_detail

        if competitors:
            winner = next((c for c in competitors if c.get("isWinner") or str(c.get("winner")).lower() == "true"), None)
            if winner:
                w_name = winner.get("name") or winner.get("displayName") or "Winner"
                return f"{w_name} won"

        if "draw" in clean_detail.lower() or "draw" in clean_raw.lower() or clean_raw == "Match drawn":
            return "Match drawn"
        if "tie" in clean_detail.lower() or "tie" in clean_raw.lower():
            return "Match tied"

        return clean_raw or clean_detail or "Match Completed"

    # 2. If match is NOT finished and has no innings data yet
    if not innings_data:
        return clean_raw or session_text or clean_detail or "In Progress"

    int_keys = sorted([int(k) for k in innings_data.keys() if k.isdigit()])
    if not int_keys:
        return clean_raw or session_text or clean_detail or "In Progress"

    inn_count = len(int_keys)
    inn1 = innings_data.get("1", {})
    inn2 = innings_data.get("2", {})
    inn3 = innings_data.get("3", {})
    inn4 = innings_data.get("4", {})

    r1, w1 = parse_runs_and_wickets(inn1)
    r2, w2 = parse_runs_and_wickets(inn2)
    r3, w3 = parse_runs_and_wickets(inn3)
    r4, w4 = parse_runs_and_wickets(inn4)

    t1_name = re.sub(r'(?:1st|2nd|3rd|4th)?\s*Innings.*$', '', inn1.get("teamName", "Team 1"), flags=re.I).strip()
    t2_name = re.sub(r'(?:1st|2nd|3rd|4th)?\s*Innings.*$', '', inn2.get("teamName", "Team 2"), flags=re.I).strip() if inn2 else "Team 2"

    def match_team(inn_team: str, ref_team: str) -> bool:
        return is_team_match(inn_team, ref_team)

    # 4th Innings: Final Chase -> ALWAYS A TARGET CHASE (Never say "trail by")
    if inn_count >= 4 and inn4:
        inn4_team = re.sub(r'(?:1st|2nd|3rd|4th)?\s*Innings.*$', '', inn4.get("teamName", t2_name), flags=re.I).strip()
        if match_team(inn4_team, t1_name):
            target = (r2 + r3) - r1 + 1
        else:
            target = (r1 + r3) - r2 + 1

        runs_needed = target - r4
        wkts_in_hand = max(0, 10 - w4)
        wkt_txt = f" ({wkts_in_hand} wkts left)" if wkts_in_hand > 0 else ""

        if runs_needed <= 0:
            return f"{inn4_team} won by {wkts_in_hand} wickets"
        else:
            sit = f"Target {target} • {inn4_team} need {runs_needed} runs to win{wkt_txt}"
            return f"{session_text} • {sit}" if session_text else sit

    # 3rd Innings: Team batting again (setting target or overcoming deficit)
    elif inn_count == 3 and inn3:
        inn3_team = re.sub(r'(?:1st|2nd|3rd|4th)?\s*Innings.*$', '', inn3.get("teamName", t1_name), flags=re.I).strip()
        wkts_in_hand = max(0, 10 - w3)
        wkt_txt = f" ({wkts_in_hand} wkts in hand)" if wkts_in_hand > 0 else ""

        is_follow_on = match_team(inn3_team, t2_name) or "f/o" in str(inn3.get("total", "")).lower() or "follow on" in str(inn3.get("total", "")).lower()

        if is_follow_on:
            curr_lead = (r2 + r3) - r1
            if curr_lead > 0:
                sit = f"{inn3_team} lead by {curr_lead} runs{wkt_txt}"
            elif curr_lead < 0:
                sit = f"{inn3_team} trail by {abs(curr_lead)} runs{wkt_txt}"
            else:
                sit = "Scores Level"
        else:
            curr_lead = (r1 + r3) - r2
            if curr_lead > 0:
                sit = f"{inn3_team} lead by {curr_lead} runs{wkt_txt}"
            elif curr_lead < 0:
                sit = f"{inn3_team} trail by {abs(curr_lead)} runs{wkt_txt}"
            else:
                sit = "Scores Level"

        return f"{session_text} • {sit}" if session_text else sit

    # 2nd Innings: Team 2 batting
    elif inn_count == 2 and inn2:
        batting_2nd = re.sub(r'(?:1st|2nd|3rd|4th)?\s*Innings.*$', '', inn2.get("teamName", t2_name), flags=re.I).strip()
        diff = r2 - r1
        wkts_in_hand = max(0, 10 - w2)
        wkt_txt = f" ({wkts_in_hand} wkts in hand)" if wkts_in_hand > 0 else ""

        is_test_match = bool(
            session_text or
            any(k in str(clean_raw).lower() for k in ["day 1", "day 2", "day 3", "day 4", "day 5", "stumps", "tea", "lunch", "test", "4-day", "5-day", "ranji", "trophy", "shield", "championship", "first-class", "fc"]) or
            any(k in str(clean_detail).lower() for k in ["day 1", "day 2", "day 3", "day 4", "day 5", "stumps", "tea", "lunch", "test", "4-day", "5-day"])
        )

        if not is_test_match:
            # Limited Overs Match (T20, ODI, T10, List A) -> 2nd Innings is ALWAYS a target chase!
            target = r1 + 1
            runs_needed = target - r2
            if runs_needed <= 0:
                return f"{batting_2nd} won by {wkts_in_hand} wickets"
            
            # Determine format overs (T20 = 20 ov, ODI = 50 ov, T10 = 10 ov)
            max_overs = 20
            tot1_str = str(inn1.get("total", "")).lower()
            tot2_str = str(inn2.get("total", "")).lower()
            c1_sc = competitors[0].get("score", "").lower() if (competitors and len(competitors) > 0) else ""
            c2_sc = competitors[1].get("score", "").lower() if (competitors and len(competitors) > 1) else ""
            all_text_format = f"{clean_raw} {clean_detail} {tot1_str} {tot2_str} {c1_sc} {c2_sc}".lower()
            
            red_m = re.search(r'(?:reduced\s+to|\/)\s*(\d+(?:\.\d+)?)\s*(?:overs|ov)', all_text_format)
            if red_m:
                try:
                    ov_val = float(red_m.group(1))
                    if 0 < ov_val <= 50:
                        max_overs = ov_val
                except Exception:
                    pass
            elif "t10" in all_text_format or "/10 ov" in all_text_format:
                max_overs = 10
            elif "odi" in all_text_format or "50 over" in all_text_format or "/50" in all_text_format:
                max_overs = 50
            elif "100" in all_text_format or "hundred" in all_text_format:
                max_overs = 16.4
            else:
                ov1_m = re.search(r'\((\d+(?:\.\d+)?)\s*ov', tot1_str)
                if ov1_m and float(ov1_m.group(1)) > 20:
                    max_overs = 50
                elif ov1_m and float(ov1_m.group(1)) < 20 and int(w1 or 0) < 10:
                    max_overs = float(ov1_m.group(1))
                else:
                    max_overs = 20

            # Extract balls bowled in 2nd innings from all available score strings
            balls_bowled = 0
            c2_score_str = competitors[1].get("score", "") if (competitors and len(competitors) > 1) else ""
            tot2_scan = f"{tot2_str} {c2_score_str} {clean_detail}"
            ov2_m = re.search(r'\((\d+(?:\.\d+)?)(?:/\d+)?\s*ov', tot2_scan, re.I)
            if ov2_m:
                ov2_val = float(ov2_m.group(1))
                full_ov = int(ov2_val)
                rem_b = int(round((ov2_val - full_ov) * 10))
                balls_bowled = full_ov * 6 + rem_b
            
            total_match_balls = int(max_overs * 6)
            balls_left = max(0, total_match_balls - balls_bowled)
            
            if balls_left > 0:
                rrr = (runs_needed / (balls_left / 6.0))
                return f"{batting_2nd} need {runs_needed} runs from {balls_left} balls (RRR: {rrr:.2f})"
            else:
                return f"{batting_2nd} need {runs_needed} runs"
        else:
            if diff > 0:
                sit = f"{batting_2nd} lead by {diff} runs{wkt_txt}"
            elif diff < 0:
                sit = f"{batting_2nd} trail by {abs(diff)} runs{wkt_txt}"
            else:
                sit = "Scores Level"
            return f"{session_text} • {sit}" if session_text else sit

    return clean_raw or session_text or clean_detail or "In Progress"

def compute_economy_rate(overs_val: Any, runs_val: Any) -> str:
    """Calculate cricket bowler economy rate (Runs conceded per 6 balls bowled) with exact ball precision."""
    try:
        if overs_val is None or runs_val is None:
            return "0.00"
        ov_str = str(overs_val).strip()
        r_str = str(runs_val).strip()
        if not ov_str or ov_str in ["0", "0.0", "-", ""]:
            return "0.00"
        r_val = float(r_str)
        if "." in ov_str:
            parts = ov_str.split(".")
            completed_overs = float(parts[0]) if parts[0] else 0.0
            balls = float(parts[1]) if len(parts) > 1 and parts[1] else 0.0
            total_overs = completed_overs + (balls / 6.0)
        else:
            total_overs = float(ov_str)
        
        if total_overs > 0:
            return f"{r_val / total_overs:.2f}"
    except Exception:
        pass
    return "0.00"

def compute_strike_rate(runs_val: Any, balls_val: Any) -> float:
    """Calculate batsman strike rate (Runs scored per 100 balls faced)."""
    try:
        r = float(str(runs_val).strip())
        b = float(str(balls_val).strip())
        if b > 0:
            return round((r / b) * 100.0, 2)
    except Exception:
        pass
    return 0.0

def extract_dismissal_map_from_items(items: List[Dict[str, Any]]) -> Dict[str, str]:
    """Extract full dismissal string (c Fielder b Bowler, b Bowler, lbw b Bowler, run out) from playbyplay items."""
    dism_map: Dict[str, str] = {}
    for it in items:
        d = it.get("dismissal", {})
        if d and d.get("dismissal"):
            b_ath = d.get("batsman", {}).get("athlete", {})
            b_name = b_ath.get("displayName") or b_ath.get("name") or ""
            bwl_ath = d.get("bowler", {}).get("athlete", {})
            bowler_name = bwl_ath.get("displayName") or bwl_ath.get("name") or bwl_ath.get("shortName") or ""
            fld_ath = d.get("fielder", {}).get("athlete", {})
            fielder_name = fld_ath.get("displayName") or fld_ath.get("name") or fld_ath.get("shortName") or ""
            w_type = str(d.get("type", "")).lower()
            d_text = str(d.get("text", "")).strip()

            dism_str = ""
            if w_type == "caught" or "c " in d_text:
                if fielder_name and bowler_name:
                    if fielder_name.lower() == bowler_name.lower():
                        dism_str = f"c & b {bowler_name}"
                    else:
                        dism_str = f"c {fielder_name} b {bowler_name}"
                elif bowler_name:
                    dism_str = f"c & b {bowler_name}" if ("c & b" in d_text or "c and b" in d_text) else f"c sub b {bowler_name}"
            elif w_type == "bowled" or " b " in d_text:
                dism_str = f"b {bowler_name}" if bowler_name else "bowled"
            elif w_type == "lbw" or "lbw" in d_text:
                dism_str = f"lbw b {bowler_name}" if bowler_name else "lbw"
            elif w_type == "stumped":
                dism_str = f"st {fielder_name} b {bowler_name}" if fielder_name else f"st (wk) b {bowler_name}"
            elif w_type == "run out" or "run out" in d_text:
                dism_str = f"run out ({fielder_name})" if fielder_name else "run out"
            elif w_type == "hit wicket":
                dism_str = f"hit wicket b {bowler_name}" if bowler_name else "hit wicket"

            if not dism_str:
                dism_str = d_text or w_type or "out"

            if b_name:
                dism_map[b_name.lower().strip()] = dism_str
    return dism_map

def match_player_dismissal(p_name: str, dism_map: Dict[str, str]) -> Optional[str]:
    """Fuzzy-match player name (e.g. 'J Hermann' -> 'jordan hermann') to retrieve accurate dismissal."""
    if not p_name or not dism_map:
        return None
    p_clean = p_name.lower().strip()
    if p_clean in dism_map:
        return dism_map[p_clean]
    # Try exact initial + surname (e.g. "J Hermann" -> "jordan hermann", "RA Hermann" -> "rubin hermann")
    parts = p_clean.split()
    if len(parts) >= 2:
        init = parts[0]
        surname = parts[-1]
        for k, v in dism_map.items():
            k_parts = k.split()
            if len(k_parts) >= 2 and k_parts[-1] == surname:
                if k_parts[0][0] == init[0]:
                    return v
    for k, v in dism_map.items():
        if k in p_clean or p_clean in k:
            return v
    return None

def compute_crr_from_score(score_txt: str) -> str:
    """Extract runs and overs from cricket score strings and compute CRR accurately."""
    try:
        s = str(score_txt).strip()
        if not s:
            return ""
        rr_m = re.search(r'RR:\s*([\d\.]+)', s, re.I)
        if rr_m:
            return rr_m.group(1).strip()
        ov_m = re.search(r'(\d+\.?\d*)\s*(?:ovs?|overs?)', s, re.I)
        if not ov_m:
            return ""
        ov_str = ov_m.group(1)
        s_without_overs = s.replace(ov_m.group(0), "")
        score_m = re.search(r'(\d+)(?:\s*[\-/]\s*\d+)?', s_without_overs)
        if not score_m:
            return ""
        runs_str = score_m.group(1)
        return compute_economy_rate(ov_str, runs_str)
    except Exception:
        pass
    return ""

def compute_current_innings_info(innings_data: Dict[str, Any], title: str = "", description: str = "", session_text: str = "") -> Dict[str, Any]:
    """Compute exact active innings (1st, 2nd, 3rd, 4th innings) and team innings number for Test/First-Class matches."""
    if not innings_data:
        return {
            "inningsNumber": "1",
            "inningsLabel": "1st Innings",
            "teamName": "",
            "teamInningsLabel": "",
            "displayBadge": "1st Innings",
            "isTestMatch": False,
            "daySession": session_text
        }

    inn_keys = sorted([int(k) for k in innings_data.keys()])
    if not inn_keys:
        return {
            "inningsNumber": "1",
            "inningsLabel": "1st Innings",
            "teamName": "",
            "teamInningsLabel": "",
            "displayBadge": "1st Innings",
            "isTestMatch": False,
            "daySession": session_text
        }

    latest_k = str(inn_keys[-1])
    active_inn = innings_data[latest_k]
    raw_team = active_inn.get("teamName", "Team")

    ordinals = ["1st", "2nd", "3rd", "4th"]
    curr_num = int(latest_k)
    match_inn_label = ordinals[curr_num - 1] + " Innings" if curr_num <= 4 else f"{curr_num}th Innings"

    is_test = (
        len(inn_keys) > 2 or
        any(k in f"{title} {description}".lower() for k in ["test", "championship", "shield", "trophy", "ranji", "4-day", "four-day", "plunket"]) or
        any(k in session_text.lower() for k in ["day 1", "day 2", "day 3", "day 4", "day 5", "stumps", "lunch", "tea"])
    )

    clean_team = re.sub(r'(?:1st|2nd|3rd|4th)?\s*Innings.*$', '', raw_team, flags=re.I).strip() or raw_team

    team_occurrences = 0
    for k in inn_keys:
        t_name = innings_data[str(k)].get("teamName", "").lower()
        if clean_team.lower().split()[0] in t_name or t_name.split()[0] in clean_team.lower():
            team_occurrences += 1

    team_occ_label = ordinals[team_occurrences - 1] if team_occurrences <= 4 else f"{team_occurrences}th"
    team_inn_label = f"{clean_team} {team_occ_label} Innings"

    display_badge = f"{match_inn_label} ({clean_team})"

    return {
        "inningsNumber": str(curr_num),
        "inningsLabel": match_inn_label,
        "teamName": clean_team,
        "teamInningsLabel": team_inn_label,
        "displayBadge": display_badge,
        "isTestMatch": is_test,
        "daySession": session_text
    }



def match_teams_in_cricbuzz_href(href: str, t1_aliases: List[str], t2_aliases: List[str], team1_name: str = "", team2_name: str = "") -> bool:
    h = href.lower().replace("_", "-")
    tokens = set(re.split(r'[/.\-_]', h))
    t1_lower = (team1_name or "").lower()
    t2_lower = (team2_name or "").lower()
    combined_teams = f"{t1_lower} {t2_lower}"

    # 1. Under-19 / Youth category protection
    is_u19 = any(k in combined_teams for k in ["u19", "under-19", "under 19", "u-19", "youth", "under19"])
    href_is_u19 = any(k in h for k in ["u19", "under-19", "u-19", "youth", "under19"])
    if is_u19 != href_is_u19:
        return False

    # 2. Women category protection
    is_women = any(k in combined_teams for k in ["women", "wmn", "womens", "women's"])
    href_is_women = any(k in h for k in ["women", "wmn", "womens"]) or any(tok.endswith("w") and len(tok) in [4, 5] for tok in tokens)
    if is_women != href_is_women:
        return False

    # 3. 'A' Team category protection (e.g. South Africa A, India A)
    is_a_team = any(re.search(r'\b[a-z]+\s+a\b', t) for t in [t1_lower, t2_lower])
    href_is_a_team = any(tok.endswith("a") and len(tok) in [4, 5] for tok in tokens) or "-a-vs-" in h or "-vs-" in h and ("-a-" in h)
    if is_a_team and not href_is_a_team:
        return False
    if not is_a_team and href_is_a_team and not is_u19 and not is_women:
        return False

    def alias_matches(alias: str) -> bool:
        a = alias.lower().strip()
        if not a or a in STOP_WORDS:
            return False
        if a in tokens:
            return True
        if f"-{a}-" in f"-{h}-":
            return True
        if "-" in a and a in h:
            return True
        if re.search(rf'(?:^|[-/]){re.escape(a)}(?:$|[-/])', h):
            return True
        # Match inside slug tokens if length >= 4 (e.g. 'limpo' in 'limpo-vs-ncape')
        if len(a) >= 4 and any(tok.startswith(a) or a in tok for tok in tokens):
            return True
        return False

    m1 = any(alias_matches(a) for a in t1_aliases)
    m2 = any(alias_matches(a) for a in t2_aliases)
    return m1 and m2

def compute_partnership_balls(innings_data: Dict[str, Any], latest_inn_key: str) -> int:
    try:
        if not innings_data or not latest_inn_key or latest_inn_key not in innings_data:
            return 0
        inn = innings_data[latest_inn_key]
        tot_str = inn.get("total", "") or inn.get("runs", "")
        fow_list = inn.get("fow", [])

        tot_ov_m = re.search(r'(\d+(?:\.\d+)?)\s*(?:ov|overs)', tot_str, re.I)
        if not tot_ov_m:
            return 0

        def ov_to_balls(ov_s):
            m = re.search(r'(\d+)(?:\.(\d+))?', str(ov_s))
            if not m: return 0
            return int(m.group(1)) * 6 + (int(m.group(2)) if m.group(2) else 0)

        curr_balls = ov_to_balls(tot_ov_m.group(1))
        prev_wkt_balls = 0
        if fow_list:
            last_f = fow_list[-1]
            prev_wkt_balls = ov_to_balls(last_f.get("overs", "0"))

        return max(0, curr_balls - prev_wkt_balls)
    except Exception:
        return 0

def format_clean_single_innings(total_str: str, runs_str: str, is_active_live_innings: bool) -> str:
    if not total_str and not runs_str:
        return ""
    t = str(total_str).strip()
    t = re.sub(r',\s*RR:\s*[\d\.]+', '', t, flags=re.I).strip()
    
    if not is_active_live_innings:
        # Completed innings -> NEVER SHOW OVERS
        if " d" in t.lower() or "dec" in t.lower():
            r = runs_str or t.split("-")[0].split("/")[0].strip()
            return f"{r} d"
        if runs_str:
            return runs_str.strip()
        r_match = re.match(r'^(\d+)', t)
        if r_match:
            return r_match.group(1)
        return re.sub(r'\s*\([^\)]*\)', '', t).strip()
    else:
        # Active ongoing innings -> SHOW OVERS e.g. "276/8 (80.5 ov)"
        t_clean = re.sub(r'\s*Overs?', ' ov', t, flags=re.I)
        t_clean = re.sub(r'(\d+)-(\d+)', r'\1/\2', t_clean)
        t_clean = re.sub(r'(\d+[\-/]\d+|\d+)\(', r'\1 (', t_clean)
        if "/10" in t_clean:
            r = runs_str or t_clean.split("/")[0].strip()
            return r
        return t_clean

def compute_team_multiscore(team_name: str, innings_data: Dict[str, Any], raw_c_score: str = "") -> str:
    clean_raw = clean_event_competitor_score(raw_c_score)
    if not innings_data:
        return clean_raw

    # If raw_c_score already contains multi-innings '&', return clean_raw
    if "&" in clean_raw:
        return clean_raw

    team_inns = []
    
    int_keys = [int(k) for k in innings_data.keys() if k.isdigit()]
    max_k_str = str(max(int_keys)) if int_keys else ""
    
    for k in sorted(innings_data.keys(), key=lambda x: int(x) if x.isdigit() else 99):
        inn = innings_data[k]
        inn_team = str(inn.get("teamName", inn.get("team", ""))).strip()
        if is_team_match(team_name, inn_team):
            tot = str(inn.get("total") or inn.get("runs") or "").strip()
            # If total is 0/0 (X ov) or 0 (X ov) with overs >= 0.2, it is impossible fielding score, do not append!
            m_zero = re.match(r'^\s*0(?:\s*/\s*0)?\s*(?:\(\s*([\d\.]+)\s*(?:ov|overs)?\s*\))?\s*$', tot, flags=re.I)
            if m_zero and float(m_zero.group(1) or 0) >= 0.2:
                continue
            team_inns.append((k, inn))
            
    # If no innings or only 1 innings for this team, return official clean_raw score
    if len(team_inns) <= 1:
        if clean_raw:
            return clean_raw
        if len(team_inns) == 1:
            tot = team_inns[0][1].get("total") or team_inns[0][1].get("runs") or ""
            r = team_inns[0][1].get("runs") or ""
            return format_clean_single_innings(tot, r, is_active_live_innings=(team_inns[0][0] == max_k_str))
        return ""
        
    # If multiple innings (e.g. Test match 1st & 2nd innings), combine them
    parts = []
    for k, inn in team_inns:
        is_active = (k == max_k_str)
        tot = inn.get("total") or inn.get("runs") or ""
        r = inn.get("runs") or ""
        formatted = format_clean_single_innings(tot, r, is_active_live_innings=is_active)
        if formatted:
            parts.append(formatted)
            
    calculated_multi = " & ".join(parts)
    if not calculated_multi:
        return clean_raw
    return calculated_multi

def normalize_competitor_score_from_raw(comp_dict: Dict[str, Any], is_test_match: bool = False) -> str:
    """Normalize competitor score string and resolve missing runs/overs from linescores if needed."""
    raw_score = comp_dict.get("score", "")
    s = clean_event_competitor_score(raw_score, is_test_match)
    linescores = comp_dict.get("linescores", [])
    
    # If linescores are present, check if this competitor has ever batted in the match
    # Linescores where isBatting is False represent fielding/bowling periods for this team!
    if linescores:
        has_batting = any(
            ls.get("isBatting") is True or 
            (ls.get("isBatting") is not False and (
                (ls.get("runs") is not None and int(ls.get("runs", 0)) > 0) or 
                (ls.get("wickets") is not None and int(ls.get("wickets", 0)) > 0)
            ))
            for ls in linescores
        )
        if not has_batting:
            return ""

    # Discard scores like "0/0", "0", or "0/0 (8.5 ov)" if the team is not actively batting
    if s:
        m_zero = re.match(r'^\s*0(?:\s*/\s*0)?\s*(?:\(\s*([\d\.]+)\s*(?:ov|overs)?\s*\))?\s*$', s, flags=re.I)
        if m_zero:
            ov_val = float(m_zero.group(1)) if m_zero.group(1) else 0.0
            if ov_val >= 0.2:
                return ""
            if not linescores:
                return ""
            has_active_bat = any(ls.get("isBatting") is True for ls in linescores)
            if not has_active_bat:
                return ""

    # If raw score has no runs or starts with "(" without runs e.g. "(86 ov)"
    if not s or not re.search(r'\d', s) or s.startswith("(") or (s and not re.match(r'^\d', s)):
        if linescores:
            parts = []
            for ls in linescores:
                # Do NOT include fielding linescores (isBatting == False)
                if ls.get("isBatting") is False:
                    continue
                r = ls.get("runs")
                w = ls.get("wickets")
                ov = ls.get("overs")
                if r is not None and str(r).isdigit() and int(r) > 0:
                    ov_s = str(ov)[:-2] if str(ov).endswith('.0') else str(ov)
                    ov_str = f" ({ov_s} ov)" if ov else ""
                    if w == 10 or str(w) == "10":
                        parts.append(f"{r}{ov_str}")
                    elif w is not None:
                        parts.append(f"{r}/{w}{ov_str}")
                    else:
                        parts.append(f"{r}{ov_str}")
            if parts:
                return " & ".join(parts)
        # If no batting runs exist for this team, they have not batted yet!
        return ""
    elif linescores and not is_test_match and "(" not in s and "ov" not in s.lower():
        # Only append overs if team has actually scored runs and was batting
        if re.match(r'^\d', s.strip()):
            bat_ls = next((ls for ls in linescores if ls.get("isBatting") is True or (ls.get("isBatting") is not False and (ls.get("runs") is not None and int(ls.get("runs", 0)) > 0))), None)
            if bat_ls:
                ov = bat_ls.get("overs")
                r = bat_ls.get("runs")
                if ov and str(ov) not in ["0", "0.0", ""] and (r is not None and int(r or 0) > 0):
                    ov_s = str(ov)[:-2] if str(ov).endswith('.0') else str(ov)
                    s = f"{s} ({ov_s} ov)"
    return s

def clean_event_competitor_score(s: str, is_test_match: bool = False) -> str:
    if not s:
        return ""
    # If string is purely overs without any runs scored e.g. "(86 ov)", "(86.0 ov)", "86 ov"
    if re.search(r'(?:ov|overs)', str(s), flags=re.I) and not re.search(r'\d+\s*/\s*\d+', str(s)) and re.fullmatch(r'\s*\(?\s*\d+(?:\.\d+)?\s*(?:ov|overs)\s*\)?\s*', str(s), flags=re.I):
        return ""
    # Discard impossible 0/0 or 0 scores with opponent overs e.g. "0/0 (8.5 ov)" or "0 (8.5 ov)"
    m_zero = re.match(r'^\s*0(?:\s*/\s*0)?\s*\(\s*([\d\.]+)\s*(?:ov|overs)?\s*\)\s*$', str(s), flags=re.I)
    if m_zero and float(m_zero.group(1)) >= 0.2:
        return ""
    s = re.sub(r',\s*RR:\s*[\d\.]+', '', str(s), flags=re.I).strip()
    parts = s.split("&")
    clean_parts = []
    for idx, p in enumerate(parts):
        is_last = (idx == len(parts) - 1)
        p_str = p.strip()
        # Discard individual parts that are purely overs e.g. "(86 ov)"
        if re.search(r'(?:ov|overs)', p_str, flags=re.I) and not re.search(r'\d+\s*/\s*\d+', p_str) and re.fullmatch(r'\s*\(?\s*\d+(?:\.\d+)?\s*(?:ov|overs)\s*\)?\s*', p_str, flags=re.I):
            continue
        # Discard parts that are 0/0 with opponent overs e.g. "0/0 (8.5 ov)"
        m_p_zero = re.match(r'^\s*0(?:\s*/\s*0)?\s*\(\s*([\d\.]+)\s*(?:ov|overs)?\s*\)\s*$', p_str, flags=re.I)
        if m_p_zero and float(m_p_zero.group(1)) >= 0.2:
            continue
        if not is_last and is_test_match:
            p_str = re.sub(r'\s*\([^\)]*\)', '', p_str).strip()
            p_str = re.sub(r'[/\\-]10', '', p_str).strip()
        else:
            p_str = re.sub(r'\s*Overs?', ' ov', p_str, flags=re.I)
            p_str = re.sub(r'(\d+)-(\d+)', r'\1/\2', p_str)
            p_str = re.sub(r'(\d+[\-/]\d+|\d+)\(', r'\1 (', p_str)
        if p_str:
            clean_parts.append(p_str)
    return " & ".join(clean_parts)

def compute_test_session(notes: List[Any], current_total_str: str, crr_str: str = "") -> str:
    """Computes runs, wickets, overs and RR for ONLY the active/current session in a Test match."""
    if not current_total_str:
        return ""
    
    s = str(current_total_str)
    if '&' in s:
        s = s.split('&')[-1].strip()
    
    cur_runs = 0
    cur_wkts = 0
    cur_balls = 0
    
    r_match = re.search(r'(\d+)(?:[/-](\d+))?', s)
    if r_match:
        cur_runs = int(r_match.group(1))
        cur_wkts = int(r_match.group(2)) if r_match.group(2) else 0
    if "/10" in s or "-10" in s or "all out" in s.lower():
        cur_wkts = 10
        
    ov_match = re.search(r'(\d+(?:\.\d+)?)\s*(?:ov|overs)', s, re.I)
    if ov_match:
        ovs = float(ov_match.group(1))
        cur_balls = int(ovs) * 6 + round((ovs - int(ovs)) * 10)
        
    if cur_balls <= 0 and cur_runs <= 0:
        return ""

    # Parse notes into innings-specific interval checkpoints
    all_innings_checkpoints = []
    current_inn_cps = [{"type": "start", "runs": 0, "wkts": 0, "balls": 0}]
    last_balls_seen = 0
    
    for n in (notes or []):
        txt = str(n).strip()
        
        # Check if innings break
        if "innings break" in txt.lower():
            m_ib = re.search(r'innings\s*break:\s*.*?(?:-\s*)?(\d+)(?:[/-](\d+))?\s*(?:in\s*)?(\d+(?:\.\d+)?)\s*overs?', txt, re.I)
            if m_ib:
                ib_ovs = float(m_ib.group(3))
                ib_balls = int(ib_ovs) * 6 + round((ib_ovs - int(ib_ovs)) * 10)
                current_inn_cps.append({
                    "type": "innings break",
                    "runs": int(m_ib.group(1)),
                    "wkts": int(m_ib.group(2)) if m_ib.group(2) else 10,
                    "balls": ib_balls
                })
            all_innings_checkpoints.append(current_inn_cps)
            current_inn_cps = [{"type": "start", "runs": 0, "wkts": 0, "balls": 0}]
            last_balls_seen = 0
            continue
            
        m = re.search(r'(lunch|tea|end\s*of\s*day|stumps):\s*.*?(?:-\s*)?(\d+)(?:[/-](\d+))?\s*(?:in\s*)?(\d+(?:\.\d+)?)\s*overs?', txt, re.I)
        if m:
            c_type = m.group(1).lower()
            c_runs = int(m.group(2))
            c_wkts = int(m.group(3)) if m.group(3) else 0
            c_ovs = float(m.group(4))
            c_balls = int(c_ovs) * 6 + round((c_ovs - int(c_ovs)) * 10)
            
            # If overs rolled backwards without an explicit innings break note, start new innings
            if c_balls < last_balls_seen and last_balls_seen > 120:
                all_innings_checkpoints.append(current_inn_cps)
                current_inn_cps = [{"type": "start", "runs": 0, "wkts": 0, "balls": 0}]
                
            current_inn_cps.append({
                "type": c_type,
                "runs": c_runs,
                "wkts": c_wkts,
                "balls": c_balls
            })
            last_balls_seen = c_balls

    all_innings_checkpoints.append(current_inn_cps)
    
    # Active innings checkpoints
    cps = all_innings_checkpoints[-1]
    valid_cps = [cp for cp in cps if cp["balls"] <= cur_balls and cp["runs"] <= cur_runs]
    if not valid_cps:
        valid_cps = [{"type": "start", "runs": 0, "wkts": 0, "balls": 0}]
        
    last_cp = valid_cps[-1]
    
    if cur_balls > last_cp["balls"]:
        # Session is in progress
        start_cp = last_cp
        end_runs, end_wkts, end_balls = cur_runs, cur_wkts, cur_balls
    else:
        # Match is currently at break (Tea / Lunch / Stumps) where cur_balls == last_cp["balls"]
        if len(valid_cps) >= 2:
            start_cp = valid_cps[-2]
            end_runs, end_wkts, end_balls = last_cp["runs"], last_cp["wkts"], last_cp["balls"]
        else:
            start_cp = valid_cps[0]
            end_runs, end_wkts, end_balls = last_cp["runs"], last_cp["wkts"], last_cp["balls"]
            
    s_runs = max(0, end_runs - start_cp["runs"])
    s_wkts = max(0, end_wkts - start_cp["wkts"])
    s_balls = max(0, end_balls - start_cp["balls"])
    
    if s_balls <= 0:
        return ""
        
    s_ov_str = f"{s_balls // 6}.{s_balls % 6}" if s_balls % 6 != 0 else f"{s_balls // 6}.0"
    s_rr = f"{s_runs / (s_balls / 6.0):.2f}"
    w_txt = f"{s_wkts} wkt" if s_wkts == 1 else f"{s_wkts} wkts"
    
    return f"{s_runs} runs, {w_txt} ({s_ov_str} ov, RR: {s_rr})"

def compute_win_probability(match_data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Computes real-time dynamic winning probability for Team 1 and Team 2 (and Draw for Tests).
    Returns structured probability metrics and momentum indicators.
    """
    competitors = match_data.get("competitors", [])
    if len(competitors) < 2:
        return {
            "team1": {"name": "Team 1", "shortName": "T1", "probability": 50.0},
            "team2": {"name": "Team 2", "shortName": "T2", "probability": 50.0},
            "isLive": False,
            "summary": "50% - 50%",
            "momentum": "Even Match"
        }

    c1 = competitors[0]
    c2 = competitors[1]
    name1 = c1.get("name", "Team 1")
    name2 = c2.get("name", "Team 2")
    short1 = c1.get("abbr") or c1.get("abbreviation") or c1.get("shortName") or name1[:3].upper()
    short2 = c2.get("abbr") or c2.get("abbreviation") or c2.get("shortName") or name2[:3].upper()

    state = str(match_data.get("state", "")).lower()
    is_completed = state in ["post", "final", "completed"]
    is_upcoming = state in ["pre", "scheduled"]
    is_test = bool(match_data.get("isTestMatch"))
    
    # 1. Completed Match
    if is_completed:
        winner = next((c for c in competitors if c.get("isWinner")), None)
        status_det = str(match_data.get("statusDetail", "")).lower()
        if "draw" in status_det:
            return {
                "team1": {"name": name1, "shortName": short1, "probability": 0.0},
                "team2": {"name": name2, "shortName": short2, "probability": 0.0},
                "draw": {"probability": 100.0},
                "isLive": False,
                "summary": "Match Drawn",
                "momentum": "Match Drawn"
            }
        elif "tied" in status_det or "tie" in status_det:
            return {
                "team1": {"name": name1, "shortName": short1, "probability": 50.0},
                "team2": {"name": name2, "shortName": short2, "probability": 50.0},
                "isLive": False,
                "summary": "Match Tied (50% - 50%)",
                "momentum": "Match Tied"
            }
        elif winner:
            w_is_c1 = (winner.get("id") == c1.get("id") or winner.get("name") == name1)
            p1 = 100.0 if w_is_c1 else 0.0
            p2 = 0.0 if w_is_c1 else 100.0
            return {
                "team1": {"name": name1, "shortName": short1, "probability": p1},
                "team2": {"name": name2, "shortName": short2, "probability": p2},
                "isLive": False,
                "summary": f"{winner.get('name', 'Winner')} won",
                "momentum": "Match Completed"
            }
        else:
            return {
                "team1": {"name": name1, "shortName": short1, "probability": 50.0},
                "team2": {"name": name2, "shortName": short2, "probability": 50.0},
                "isLive": False,
                "summary": "Match Completed",
                "momentum": "Match Completed"
            }

    # 2. Upcoming Match
    if is_upcoming:
        return {
            "team1": {"name": name1, "shortName": short1, "probability": 50.0},
            "team2": {"name": name2, "shortName": short2, "probability": 50.0},
            "isLive": False,
            "summary": "Pre-Match: 50% - 50%",
            "momentum": "Even Contest"
        }

    # 3. Live Match Calculation
    innings = match_data.get("innings", {})
    inn_keys = sorted([int(k) for k in innings.keys() if str(k).isdigit()])
    
    def parse_score(s_val):
        if not s_val: return 0, 0, 0.0
        s = str(s_val).strip()
        runs, wkts, ovs = 0, 0, 0.0
        m_r = re.search(r'(\d+)(?:[/-](\d+))?', s)
        if m_r:
            runs = int(m_r.group(1))
            wkts = int(m_r.group(2)) if m_r.group(2) else 0
        if "all out" in s.lower() or "/10" in s or "-10" in s:
            wkts = 10
        m_o = re.search(r'(\d+(?:\.\d+)?)\s*(?:ov|overs)', s, re.I)
        if m_o:
            ovs = float(m_o.group(1))
        return runs, wkts, ovs

    if is_test:
        # Test Match Dynamic Probability (Team 1, Team 2, Draw)
        status_det = str(match_data.get("statusDetail", "")).lower()
        day_m = re.search(r'day\s*(\d+)', status_det)
        cur_day = int(day_m.group(1)) if day_m else min(5, max(1, len(inn_keys)))
        
        t1_runs, t2_runs = 0, 0
        t1_wkts_lost, t2_wkts_lost = 0, 0
        
        if innings:
            for k in inn_keys:
                inn_obj = innings[str(k)]
                t_name = str(inn_obj.get("teamName", "")).lower()
                tot_str = f"{inn_obj.get('runs', '')} {inn_obj.get('total', '')}"
                r, w, o = parse_score(tot_str)
                if any(w_alias in t_name for w_alias in [name1.lower(), short1.lower()]):
                    t1_runs += r
                    t1_wkts_lost += w
                else:
                    t2_runs += r
                    t2_wkts_lost += w
        else:
            r1, w1, o1 = parse_score(c1.get("score", ""))
            r2, w2, o2 = parse_score(c2.get("score", ""))
            t1_runs, t1_wkts_lost = r1, w1
            t2_runs, t2_wkts_lost = r2, w2
                
        run_diff = t1_runs - t2_runs
        draw_prob = max(5.0, 50.0 - (cur_day - 1) * 10.0 - (len(inn_keys) - 1) * 6.0)
        remaining_prob = 100.0 - draw_prob
        
        z = run_diff / 120.0 + (t2_wkts_lost - t1_wkts_lost) * 0.15
        t1_share = 1.0 / (1.0 + math.exp(-z))
        
        p1 = round(remaining_prob * t1_share, 1)
        p2 = round(remaining_prob * (1.0 - t1_share), 1)
        draw_prob = round(100.0 - p1 - p2, 1)
        
        fav = name1 if p1 >= p2 else name2
        fav_p = max(p1, p2)
        summary = f"{fav} {fav_p}% | Draw {draw_prob}%"
        momentum = f"{fav} in control" if fav_p > 55 else "Even Test Contest"
        
        return {
            "team1": {"name": name1, "shortName": short1, "probability": p1},
            "team2": {"name": name2, "shortName": short2, "probability": p2},
            "draw": {"probability": draw_prob},
            "isLive": True,
            "summary": summary,
            "momentum": momentum
        }
    else:
        # Limited Overs (T20 / ODI)
        max_overs = 20.0 if any(k in f"{match_data.get('description', '')} {match_data.get('title', '')}".lower() for k in ["t20", "twenty20"]) else 50.0
        
        if len(inn_keys) <= 1:
            inn1 = innings.get(str(inn_keys[0])) if inn_keys else {}
            t_name = str(inn1.get("teamName", "")).lower() if inn1 else ""
            t1_is_batting = any(w in t_name for w in [name1.lower(), short1.lower()]) if t_name else True
            
            tot_str = f"{inn1.get('runs', '')} {inn1.get('total', '')}" if inn1 else (c1.get("score", "") if t1_is_batting else c2.get("score", ""))
            r, w, o = parse_score(tot_str)
            full_ov = math.floor(o)
            balls = full_ov * 6 + round((o - full_ov) * 10)
            tot_balls = int(max_overs * 6)
            rem_balls = max(0, tot_balls - balls)
            
            crr = (r / (balls / 6.0)) if balls > 0 else 6.0
            par_rr = 8.5 if max_overs == 20 else 5.8
            wkts_in_hand = max(0, 10 - w)
            
            proj_runs = r + (rem_balls / 6.0) * (crr * 0.6 + par_rr * 0.4) * ((wkts_in_hand / 10.0) ** 0.3)
            par_total = par_rr * max_overs
            
            diff = proj_runs - par_total
            z = diff / (25.0 if max_overs == 20 else 50.0)
            bat_prob = 1.0 / (1.0 + math.exp(-z))
            
            p1 = round(bat_prob * 100.0, 1) if t1_is_batting else round((1.0 - bat_prob) * 100.0, 1)
            p2 = round(100.0 - p1, 1)
            
            fav = name1 if p1 >= p2 else name2
            fav_p = max(p1, p2)
            summary = f"{fav} Win Prob: {fav_p}%"
            momentum = f"{fav} holding momentum" if fav_p > 55 else "Balanced Match"
            
            return {
                "team1": {"name": name1, "shortName": short1, "probability": p1},
                "team2": {"name": name2, "shortName": short2, "probability": p2},
                "isLive": True,
                "summary": summary,
                "momentum": momentum
            }
        else:
            # 2nd Innings (The Chase)
            inn1 = innings.get(str(inn_keys[0]), {})
            inn2 = innings.get(str(inn_keys[1]), {})
            
            r1, w1, o1 = parse_score(f"{inn1.get('runs', '')} {inn1.get('total', '')}")
            r2, w2, o2 = parse_score(f"{inn2.get('runs', '')} {inn2.get('total', '')}")
            
            target = r1 + 1
            runs_needed = target - r2
            full_ov = math.floor(o2)
            balls_bowled = full_ov * 6 + round((o2 - full_ov) * 10)
            tot_balls = int(max_overs * 6)
            balls_left = max(0, tot_balls - balls_bowled)
            wkts_left = max(0, 10 - w2)
            
            t2_team = str(inn2.get("teamName", "")).lower()
            t1_is_chasing = any(w in t2_team for w in [name1.lower(), short1.lower()])
            
            if runs_needed <= 0:
                chase_prob = 100.0
            elif wkts_left <= 0 or (balls_left == 0 and runs_needed > 0):
                chase_prob = 0.0
            else:
                rrr = (runs_needed / (balls_left / 6.0)) if balls_left > 0 else 99.0
                crr = (r2 / (balls_bowled / 6.0)) if balls_bowled > 0 else 6.0
                benchmark_rrr = (target / max_overs)
                
                z = (
                    1.4 * ((wkts_left / 10.0) ** 0.65)
                    - 0.35 * (rrr - benchmark_rrr)
                    + 0.12 * (crr - rrr)
                )
                chase_prob = 1.0 / (1.0 + math.exp(-z))
                chase_prob = min(99.0, max(1.0, chase_prob * 100.0))
            
            p1 = round(chase_prob, 1) if t1_is_chasing else round(100.0 - chase_prob, 1)
            p2 = round(100.0 - p1, 1)
            
            chaser_name = name1 if t1_is_chasing else name2
            defender_name = name2 if t1_is_chasing else name1
            fav = chaser_name if chase_prob >= 50.0 else defender_name
            fav_p = max(p1, p2)
            
            summary = f"{chaser_name} needs {max(0, runs_needed)} in {balls_left}b ({fav_p}%)"
            momentum = f"{chaser_name} cruising" if chase_prob > 70 else (f"{defender_name} applying pressure" if chase_prob < 35 else "Tight Finish Ahead")
            
            return {
                "team1": {"name": name1, "shortName": short1, "probability": p1},
                "team2": {"name": name2, "shortName": short2, "probability": p2},
                "isLive": True,
                "summary": summary,
                "momentum": momentum
            }

class ESPNClient:
    def __init__(self):
        self.session = requests.Session()
        self.session.verify = False
        self.session.headers.update({
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
            "Accept": "application/json"
        })
        self._cache: Dict[str, Any] = {}
        self._cache_ttl = 3 # seconds

    def _get_cached(self, key: str) -> Optional[Any]:
        if key in self._cache:
            entry = self._cache[key]
            if time.time() - entry["time"] < self._cache_ttl:
                return entry["data"]
        return None

    def _set_cached(self, key: str, data: Any):
        self._cache[key] = {"time": time.time(), "data": data}

    def _get_active_series_list(self) -> List[Dict[str, str]]:
        """Return list of currently active bilateral tours and featured tournaments."""
        cache_key = "active_series_list"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return cached

        # Pinned major active bilateral series and tournaments to guarantee they are never missed
        pinned = [
            {"id": "24677", "name": "Afghanistan tour of India [Sep 2026] 2026"},
            {"id": "1496567", "name": "Sri Lanka tour of England 2026"},
            {"id": "1530201", "name": "Australia tour of Zimbabwe 2026"},
            {"id": "1552314", "name": "Pakistan Under-19s tour of England 2026"},
            {"id": "1552017", "name": "Australia A Women tour of India 2026"}
        ]
        series_map = {item["id"]: item for item in pinned}

        # Dynamically discover any active series from Cricinfo live scores page
        try:
            r = self.session.get("https://www.espncricinfo.com/live-cricket-score", timeout=5)
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, "html.parser")
                int_keywords = [
                    "india", "afghanistan", "australia", "england", "pakistan", "south-africa",
                    "new-zealand", "sri-lanka", "west-indies", "bangladesh", "zimbabwe", "ireland",
                    "t20", "odi", "cup", "trophy", "caribbean", "cpl"
                ]
                for a in soup.find_all("a", href=True):
                    href = a.get("href", "")
                    m = re.search(r'/series/([a-z0-9\-]+)-(\d+)', href)
                    if m:
                        slug, s_id = m.group(1), m.group(2)
                        if any(k in slug.lower() for k in int_keywords):
                            if s_id not in series_map:
                                clean_name = slug.replace("-", " ").title()
                                series_map[s_id] = {"id": s_id, "name": clean_name}
        except Exception as e:
            logger.warning(f"Could not auto-discover active series: {e}")

        result = list(series_map.values())
        # Cache active series list for 10 minutes (600s)
        self._cache[cache_key] = {"time": time.time() + 590, "data": result}
        return result

    def _fetch_series_matches(self, series_id: str, series_name: str = "") -> List[Dict[str, Any]]:
        """Fetch all matches for a specific series/tour from ESPN site scoreboard."""
        cache_key = f"series_matches_{series_id}"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return cached

        series_matches = []
        year = time.strftime("%Y")
        urls = [
            f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{series_id}/scoreboard?dates={year}",
            f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{series_id}/scoreboard"
        ]

        for url in urls:
            try:
                resp = self.session.get(url, timeout=5)
                if resp.status_code == 200:
                    data = resp.json()
                    leagues = data.get("leagues", [])
                    actual_league_id = leagues[0].get("id", series_id) if leagues else series_id
                    actual_league_name = leagues[0].get("name", series_name) if leagues else series_name
                    events = data.get("events", [])
                    for ev in events:
                        parsed = self._parse_event(ev, actual_league_id, actual_league_name)
                        if parsed:
                            series_matches.append(parsed)
                    if series_matches:
                        break
            except Exception as e:
                logger.warning(f"Error fetching series {series_id} from {url}: {e}")

        # Cache series matches for 60 seconds
        self._cache[cache_key] = {"time": time.time(), "data": series_matches}
        return series_matches

    def get_live_matches(self) -> Dict[str, Any]:
        """Fetch all ongoing, recent, and upcoming cricket matches from ESPN, enriched with active series."""
        cache_key = "scoreboard_cricket"
        cached = self._get_cached(cache_key)
        if cached:
            return cached

        matches = []
        live_list = []
        recent_list = []
        upcoming_list = []
        seen_event_ids = set()

        # 1. Fetch ESPN rolling scoreboard/header (today's active / scheduled matches)
        url = "https://site.web.api.espn.com/apis/v2/scoreboard/header?sport=cricket"
        try:
            resp = self.session.get(url, timeout=10)
            if resp.status_code == 200:
                data = resp.json()
                sports = data.get("sports", [])
                for sport in sports:
                    for league in sport.get("leagues", []):
                        league_id = league.get("id", "")
                        league_name = league.get("name", "Cricket League")

                        for event in league.get("events", []):
                            parsed_event = self._parse_event(event, league_id, league_name)
                            if parsed_event:
                                eid = str(parsed_event.get("id", ""))
                                if eid and eid not in seen_event_ids:
                                    seen_event_ids.add(eid)
                                    state = parsed_event["state"].lower()
                                    if state in ["in", "live"]:
                                        live_list.append(parsed_event)
                                    elif state in ["post", "final", "completed"]:
                                        recent_list.append(parsed_event)
                                    else:
                                        upcoming_list.append(parsed_event)
        except Exception as e:
            logger.error(f"Error fetching ESPN scoreboard: {e}")

        # 2. Enrich with active ongoing bilateral series / tours (prevents missing matches on rest days)
        try:
            active_series = self._get_active_series_list()
            def _fetch_helper(s_item):
                return self._fetch_series_matches(s_item["id"], s_item.get("name", ""))

            with ThreadPoolExecutor(max_workers=5) as executor:
                series_results = list(executor.map(_fetch_helper, active_series[:6]))

            for s_matches in series_results:
                for parsed_event in s_matches:
                    eid = str(parsed_event.get("id", ""))
                    if eid and eid not in seen_event_ids:
                        seen_event_ids.add(eid)
                        state = parsed_event["state"].lower()
                        if state in ["in", "live"]:
                            live_list.append(parsed_event)
                        elif state in ["post", "final", "completed"]:
                            recent_list.append(parsed_event)
                        else:
                            upcoming_list.append(parsed_event)
        except Exception as e:
            logger.error(f"Error enriching with active series: {e}")

        # 3. Enrich any live/active matches that have blank ESPN scores (e.g. Pakistan Domestic Silver League) from CREX
        try:
            needs_crex = [m for m in live_list if (not m["competitors"][0].get("score") and not m["competitors"][1].get("score"))]
            if needs_crex:
                crex_idx = self._get_crex_home_index()
                if crex_idx and crex_idx.get("matches"):
                    for m in live_list[:]:
                        c0, c1 = m["competitors"][0], m["competitors"][1]
                        if c0.get("score") or c1.get("score"):
                            continue
                        cm = self._match_crex_home_entry(c0.get("name", ""), c1.get("name", ""), c0.get("abbr", ""), c1.get("abbr", ""), crex_idx)
                        if not cm:
                            continue
                        sv_j = cm.get("j_fmt", "")
                        sv_k = cm.get("k_fmt", "")
                        if sv_j and self._teams_roughly_match(c0.get("name", ""), cm.get("t1_name", ""), c0.get("abbr", ""), cm.get("t1_short", "")):
                            c0["score"] = sv_j
                            if sv_k:
                                c1["score"] = sv_k
                        elif sv_j:
                            c1["score"] = sv_j
                            if sv_k:
                                c0["score"] = sv_k
                        res_txt = cm.get("res", "")
                        if res_txt:
                            m["statusText"] = res_txt
                            m["statusDetail"] = res_txt
                            if cm.get("is_completed"):
                                m["state"] = "post"
                                live_list.remove(m)
                                recent_list.insert(0, m)
        except Exception as e:
            logger.debug(f"CREX live list enrichment skipped: {e}")

        # Sort recent matches by date descending (latest match first)
        recent_list.sort(key=lambda m: str(m.get("date", "")), reverse=True)
        # Sort upcoming matches by date ascending (closest upcoming match first)
        upcoming_list.sort(key=lambda m: str(m.get("date", "")))

        # Combined matches: live first, then recent, then upcoming
        matches = live_list + recent_list + upcoming_list

        result = {
            "total": len(matches),
            "matches": matches,
            "categories": {
                "live": live_list,
                "recent": recent_list,
                "upcoming": upcoming_list
            },
            "timestamp": time.strftime("%Y-%m-%d %H:%M:%S")
        }

        self._set_cached(cache_key, result)
        return result


    def _is_second_xi_match(self, league_name: str, name: str, desc: str, competitors: List[Dict[str, Any]]) -> bool:
        check_text = f"{league_name} {name} {desc}".lower()
        second_xi_keywords = [
            "second eleven", "2nd eleven", "second xi", "2nd xi", "2nd-xi", "second-xi", "2ndxi",
            "county 2nd", "county second xi", "county 2nd xi", "sec xi", "sec 11",
            "2nd 11", "second 11"
        ]
        if any(k in check_text for k in second_xi_keywords):
            return True

        # Filter out Premier Limited Over Tournament as requested by user
        if "premier limited" in check_text or "premier limited over" in check_text:
            return True

        for c in competitors:
            c_name = str(c.get("displayName") or c.get("name") or "").lower()
            if any(k in c_name for k in second_xi_keywords):
                return True
            if "premier limited" in c_name:
                return True
        return False

    def _parse_event(self, event: Dict[str, Any], league_id: str, league_name: str) -> Optional[Dict[str, Any]]:
        try:
            event_id = str(event.get("id", ""))
            if not event_id:
                return None

            comp_obj = event.get("competitions", [{}])[0] if event.get("competitions") else {}

            name = event.get("name", "Match")
            short_name = event.get("shortName", name)
            description = event.get("description", "") or comp_obj.get("description", "")
            location = event.get("location", "") or comp_obj.get("venue", {}).get("fullName", "")
            date_str = event.get("date", "")
            event_type = event.get("eventType", "Match")

            competitors_raw = event.get("competitors", []) or comp_obj.get("competitors", [])
            # Filter out County Second XI / 2nd XI matches
            if self._is_second_xi_match(league_name, name, description, competitors_raw):
                return None
            
            full_status = event.get("fullStatus") or event.get("status") or comp_obj.get("status", {})
            if not isinstance(full_status, dict):
                full_status = {}
            status_type = full_status.get("type", {})
            if isinstance(status_type, dict):
                state = status_type.get("state", "")
                status_detail = status_type.get("detail", full_status.get("summary", "Scheduled"))
            else:
                state = str(status_type)
                status_detail = str(full_status.get("summary", "Scheduled"))

            if not state and isinstance(event.get("status"), str):
                state = event.get("status")
            elif not state:
                state = "pre"
            state = str(state)
            
            # Use longSummary or summary if available (contains lead / trail info)
            long_summary = full_status.get("longSummary") or full_status.get("summary") or event.get("summary", "")

            # Sort competitors so the team batting first (1st Innings) is ALWAYS on TOP (index 0),
            # and the team batting second / chasing target (2nd Innings) is at index 1
            def comp_sort_key(c):
                sc = str(c.get("score", "")).lower()
                ord_val = int(c.get("order", 99))
                if "target" in sc or "need" in sc:
                    return (2, ord_val)
                for ls in c.get("linescores", []):
                    if ls.get("target") or ls.get("period") == 2:
                        return (2, ord_val)
                return (1, ord_val)

            competitors_raw = sorted(competitors_raw, key=comp_sort_key)
            competitors = []
            for comp in competitors_raw:
                t = comp.get("team", {}) if isinstance(comp.get("team"), dict) else {}
                c_id = str(comp.get("id", "") or t.get("id", ""))
                c_team = comp.get("displayName") or comp.get("name") or t.get("displayName") or t.get("name", "Team")
                c_abbr = comp.get("abbreviation") or t.get("abbreviation", "")
                c_score = normalize_competitor_score_from_raw(comp)
                c_logo = extract_safe_logo(comp) or extract_safe_logo(t, c_id)
                c_home_away = comp.get("homeAway", "neutral")
                c_winner = bool(comp.get("winner") is True or str(comp.get("winner", "")).lower() == "true")
                c_order = comp.get("order", 1)

                competitors.append({
                    "id": c_id,
                    "name": c_team,
                    "abbr": c_abbr,
                    "score": c_score,
                    "logo": c_logo,
                    "order": c_order,
                    "homeAway": c_home_away,
                    "isWinner": c_winner
                })

            is_live = (state.lower() in ["in", "live"]) or event.get("liveAvailable", False)

            notes = event.get("notes", []) or comp_obj.get("notes", [])
            toss_info = ""
            for note in notes:
                if isinstance(note, dict) and note.get("type") == "toss":
                    toss_info = note.get("text", "")
                    break

            is_test = any(k in f"{name} {description} {league_name} {status_detail}".lower() for k in [
                "test", "championship", "shield", "trophy", "ranji", "4-day", "four-day", "plunket", "day 1", "day 2", "day 3", "day 4", "day 5"
            ])

            s1 = competitors[0].get("score", "") if len(competitors) > 0 else ""
            s2 = competitors[1].get("score", "") if len(competitors) > 1 else ""
            c1_has_2 = "&" in s1
            c2_has_2 = "&" in s2
            c1_has_1 = bool(s1.strip() and s1.strip() != "-")
            c2_has_1 = bool(s2.strip() and s2.strip() != "-")

            if c1_has_2 and c2_has_2:
                event_inn_label = "4th Innings"
            elif c1_has_2 or c2_has_2:
                event_inn_label = "3rd Innings"
            elif c1_has_1 and c2_has_1:
                event_inn_label = "2nd Innings"
            elif c1_has_1 or c2_has_1:
                event_inn_label = "1st Innings"
            else:
                event_inn_label = "1st Innings"

            # Accurate Stumps / Day Break check (Trigger ONLY when day's play has ended)
            st_desc = str(status_type.get("description", "")).strip() if isinstance(status_type, dict) else ""
            st_det = str(status_type.get("detail", "")).strip() if isinstance(status_type, dict) else ""
            st_state = str(status_type.get("state", state)).strip().lower() if isinstance(status_type, dict) else state.lower()
            event_notes = notes

            is_stumps = (
                "stumps" in st_desc.lower() or 
                "stumps" in st_det.lower() or 
                "close of play" in st_desc.lower() or 
                "close of play" in st_det.lower() or
                "end of day" in st_desc.lower()
            ) and st_state == "in"

            day_num = ""
            if full_status.get("dayNumber"):
                day_num = str(full_status.get("dayNumber"))
            if not day_num and full_status.get("session"):
                dm = re.search(r'day\s*(\d+)', str(full_status.get("session")), re.I)
                if dm:
                    day_num = dm.group(1)
            if not day_num:
                day_m = re.search(r'day\s*(\d+)', f"{st_desc} {st_det} {long_summary}", re.I)
                if day_m:
                    day_num = day_m.group(1)
            if not day_num and is_stumps:
                day_notes = [str(n.get("text", "")) for n in event_notes if isinstance(n, dict) and re.search(r'day\s*(\d+)', str(n.get("text", "")), re.I)]
                if day_notes:
                    last_m = re.search(r'day\s*(\d+)', day_notes[-1], re.I)
                    if last_m:
                        day_num = last_m.group(1)

            if is_stumps and day_num:
                status_detail = f"DAY {day_num} - STUMPS"
            elif is_stumps:
                status_detail = "STUMPS"
            elif st_state == "in" and "lunch" in st_desc.lower():
                status_detail = f"DAY {day_num} - LUNCH" if day_num else "LUNCH"
            elif st_state == "in" and "tea" in st_desc.lower():
                status_detail = f"DAY {day_num} - TEA" if day_num else "TEA"
            elif st_state == "in" and not is_stumps:
                status_detail = "Live"

            if state.lower() in ["post", "final", "completed"]:
                if long_summary and long_summary.lower() not in ["final", "live", "scheduled"]:
                    status_detail = long_summary
                elif st_desc and st_desc.lower() not in ["final", "live", "scheduled"]:
                    status_detail = st_desc
                match_summary_text = status_detail
            else:
                # If summary contains lead or trail, prioritize it for clear display
                match_summary_text = long_summary if (long_summary and long_summary.lower() != 'live') else status_detail

            event_dict = {
                "id": event_id,
                "leagueId": league_id,
                "leagueName": league_name,
                "name": name,
                "shortName": short_name,
                "description": description,
                "location": location,
                "date": date_str,
                "eventType": event_type,
                "state": state,
                "isLive": is_live,
                "isTestMatch": is_test,
                "inningsLabel": event_inn_label,
                "statusDetail": status_detail,
                "summary": match_summary_text,
                "toss": toss_info,
                "competitors": competitors
            }

            potm_obj = None
            pots_obj = None
            fa_list = (
                event.get("featuredAthletes", []) or 
                full_status.get("featuredAthletes", []) or 
                comp_obj.get("status", {}).get("featuredAthletes", []) or 
                comp_obj.get("featuredAthletes", []) or 
                comp_obj.get("leaders", [])
            )
            for fa in fa_list:
                if not isinstance(fa, dict):
                    continue
                d_name = str(fa.get("displayName", "")).lower()
                f_name = str(fa.get("name", "")).lower()
                ath = fa.get("athlete", {})
                t_info = fa.get("team", {})

                # Player of the Series / Tournament
                if not pots_obj and any(k in d_name or k in f_name for k in ["series", "tournament", "pots", "pott"]):
                    hshot = ath.get("headshot", {}).get("href", "") if isinstance(ath.get("headshot"), dict) else str(ath.get("headshot") or "")
                    pots_obj = {
                        "id": str(ath.get("id", "")),
                        "name": ath.get("displayName", ath.get("name", "")),
                        "shortName": ath.get("shortName", ""),
                        "headshot": hshot,
                        "teamId": str(t_info.get("id", "")),
                        "teamName": t_info.get("name", t_info.get("displayName", "")),
                        "title": fa.get("displayName", "Player of the Series")
                    }
                # Player of the Match
                elif not potm_obj and any(k in d_name or k in f_name for k in ["match", "potm"]):
                    hshot = ath.get("headshot", {}).get("href", "") if isinstance(ath.get("headshot"), dict) else str(ath.get("headshot") or "")
                    potm_obj = {
                        "id": str(ath.get("id", "")),
                        "name": ath.get("displayName", ath.get("name", "")),
                        "shortName": ath.get("shortName", ""),
                        "headshot": hshot,
                        "teamId": str(t_info.get("id", "")),
                        "teamName": t_info.get("name", t_info.get("displayName", "")),
                        "title": fa.get("displayName", "Player of the Match")
                    }

            if not potm_obj or not pots_obj:
                for note in notes:
                    txt = note.get("text", "") if isinstance(note, dict) else str(note)
                    if not potm_obj:
                        m_potm = re.search(r"(?:player|man)\s+of\s+the\s+match\s*[:-]\s*([A-Za-z\s\.\'\-]+)", txt, re.I)
                        if m_potm:
                            potm_obj = {
                                "name": m_potm.group(1).strip(),
                                "title": "Player of the Match"
                            }
                    if not pots_obj:
                        m_pots = re.search(r"(?:player|man)\s+of\s+the\s+(series|tournament)\s*[:-]\s*([A-Za-z\s\.\'\-]+)", txt, re.I)
                        if m_pots:
                            award_name = m_pots.group(1).capitalize()
                            pots_obj = {
                                "name": m_pots.group(2).strip(),
                                "title": f"Player of the {award_name}"
                            }

            if potm_obj:
                event_dict["playerOfTheMatch"] = potm_obj
            if pots_obj:
                event_dict["playerOfTheSeries"] = pots_obj

            event_dict["winProbability"] = compute_win_probability(event_dict)
            return event_dict
        except Exception as e:
            logger.warning(f"Error parsing event {event.get('id')}: {e}")
            return None

    def get_match_summary(self, league_id: str, event_id: str) -> Dict[str, Any]:
        """Fetch full scorecard, live crease status, bowlers, recent balls, lineups & commentary."""
        cache_key = f"match_{league_id}_{event_id}"
        cached = self._get_cached(cache_key)
        if cached:
            return cached

        # 1. Fetch ESPN summary endpoint
        url = f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{league_id}/summary?event={event_id}"
        raw = {}
        try:
            resp = self.session.get(url, timeout=8)
            if resp.status_code == 200:
                raw = resp.json()
        except Exception:
            pass

        header = raw.get("header", {})
        game_info = raw.get("gameInfo", {})
        notes_raw = raw.get("notes", [])
        rosters_raw = raw.get("rosters", [])
        full_squads_raw = raw.get("squads", [])
        matchcards_raw = raw.get("matchcards", [])
        leaders_raw = raw.get("leaders", [])
        odds_raw = raw.get("odds", [])

        competitions = header.get("competitions", [{}])[0]
        status_info = competitions.get("status", {})
        status_type = status_info.get("type", {})
        match_state = status_type.get("state", "in")
        raw_status_detail = status_type.get("detail", "Live")
        raw_status_summary = status_info.get("summary", "")
        session_text = status_info.get("session", "")
        
        competitors = []
        raw_comps = competitions.get("competitors", [])
        # Sort competitors so the team batting first (1st Innings) is ALWAYS on TOP (index 0),
        # and the team batting second / chasing target (2nd Innings) is at index 1
        def comp_sort_key(c):
            sc = str(c.get("score", "")).lower()
            ord_val = int(c.get("order", 99))
            if "target" in sc or "need" in sc:
                return (2, ord_val)
            for ls in c.get("linescores", []):
                if ls.get("target") or ls.get("period") == 2:
                    return (2, ord_val)
            return (1, ord_val)

        raw_comps = sorted(raw_comps, key=comp_sort_key)
        for c in raw_comps:
            team_info = c.get("team", {})
            team_id = str(team_info.get("id", c.get("id", "")))
            logo_url = extract_safe_logo(team_info, team_id)

            competitors.append({
                "id": team_id,
                "name": team_info.get("displayName", team_info.get("name", "")),
                "abbr": team_info.get("abbreviation", ""),
                "score": normalize_competitor_score_from_raw(c),
                "logo": logo_url,
                "order": c.get("order", 1),
                "isWinner": bool(c.get("winner") is True or str(c.get("winner", "")).lower() == "true"),
                "homeAway": c.get("homeAway", "neutral")
            })

        # Collect expected player names from rosters_raw / full_squads_raw for cross-match sanity validation
        expected_players = set()
        for r in rosters_raw:
            for a in r.get("roster", []):
                p_disp = a.get("athlete", {}).get("displayName", "")
                if p_disp:
                    expected_players.add(p_disp.lower())
        for s in full_squads_raw:
            for a in s.get("athletes", []):
                p_disp = a.get("displayName", "")
                if p_disp:
                    expected_players.add(p_disp.lower())

        # Process baseline ESPN scorecard
        espn_innings = self._process_matchcards(matchcards_raw)

        # 2. Check if a more comprehensive scorecard is available via Cricbuzz matching
        team_names = [c["name"] for c in competitors if c.get("name")]
        team_abbrs = [c.get("abbr", "") for c in competitors]
        full_innings = None
        if len(team_names) >= 2:
            abbr1 = team_abbrs[0] if len(team_abbrs) >= 1 else ""
            abbr2 = team_abbrs[1] if len(team_abbrs) >= 2 else ""
            full_innings = self._fetch_cricbuzz_scorecard(team_names[0], team_names[1], expected_players=expected_players, team1_abbr=abbr1, team2_abbr=abbr2)

        if full_innings and self._is_scorecard_more_complete(full_innings, espn_innings):
            innings_data = full_innings
        else:
            innings_data = espn_innings

        # 2.1 Extract full batting/bowling/extras/FOW scorecard from ESPN rosters linescores
        # (Essential for Pakistan Domestic, U19, Associate & regional tournaments where ESPN omits matchcards)
        cur_bat_count = sum(len(inn.get("batting", [])) for inn in innings_data.values()) if innings_data else 0
        if not innings_data or cur_bat_count == 0:
            roster_innings = self._extract_scorecard_from_rosters(rosters_raw, header)
            if roster_innings and self._is_scorecard_more_complete(roster_innings, innings_data):
                innings_data = roster_innings

        # 2.2 Fallback for U19, youth, or regional tours where ESPN API matchcards are missing:
        # Fetch directly from ESPN India mobile/desktop live HTML scorecard
        web_crease_data = None
        cur_bat_count = sum(len(inn.get("batting", [])) for inn in innings_data.values()) if innings_data else 0
        if not innings_data or cur_bat_count == 0:
            web_innings, web_crease = self._fetch_espn_web_scorecard(league_id, event_id)
            if web_innings:
                innings_data = web_innings
            if web_crease and web_crease.get("hasLiveCrease"):
                web_crease_data = web_crease

        # 2.5 Always fetch playbyplay for live timeline, full scorecards, and all innings
        pbp_innings, pbp_crease, pbp_commentary = self._fetch_playbyplay_data(league_id, event_id, header)
        if pbp_innings:
            pbp_inn_count = len(pbp_innings)
            cur_inn_count = len(innings_data) if innings_data else 0
            
            pbp_fow_count = sum(len(inn.get("fow", [])) for inn in pbp_innings.values())
            cur_fow_count = sum(len(inn.get("fow", [])) for inn in innings_data.values()) if innings_data else 0
            
            pbp_bat_count = sum(len(inn.get("batting", [])) for inn in pbp_innings.values())
            cur_bat_count = sum(len(inn.get("batting", [])) for inn in innings_data.values()) if innings_data else 0

            # If playbyplay has more innings (e.g. 2nd innings started) or more wickets or fresher batting:
            if not innings_data or pbp_inn_count > cur_inn_count or pbp_fow_count > cur_fow_count or (pbp_bat_count > 0 and cur_bat_count == 0):
                innings_data = pbp_innings
            else:
                for inn_k, inn_v in pbp_innings.items():
                    if inn_k not in innings_data or len(innings_data[inn_k].get("batting", [])) == 0:
                        innings_data[inn_k] = inn_v
                    elif len(inn_v.get("fow", [])) > len(innings_data[inn_k].get("fow", [])):
                        innings_data[inn_k] = inn_v
                    else:
                        if (not innings_data[inn_k].get("extras") or innings_data[inn_k].get("extras") == "0") and inn_v.get("extras") and inn_v.get("extras") != "0":
                            innings_data[inn_k]["extras"] = inn_v.get("extras")

        # 2.6 Fallback via CREX public scorecard/live feed for Pakistan Domestic / regional leagues
        # when ESPN summary, rosters, playbyplay, and Cricbuzz all returned empty innings.
        crex_payload = None
        crex_recent_overs = None
        cur_bat_count = sum(len(inn.get("batting", [])) for inn in innings_data.values()) if innings_data else 0
        if (not innings_data or cur_bat_count == 0) and len(team_names) >= 2:
            abbr1 = team_abbrs[0] if len(team_abbrs) >= 1 else ""
            abbr2 = team_abbrs[1] if len(team_abbrs) >= 2 else ""
            crex_payload = self._fetch_crex_match_payload(team_names[0], team_names[1], abbr1, abbr2)
            if crex_payload:
                if crex_payload.get("innings"):
                    innings_data = crex_payload["innings"]
                if crex_payload.get("status_text"):
                    raw_status_summary = crex_payload["status_text"]
                    raw_status_detail = crex_payload["status_text"]
                if crex_payload.get("is_completed"):
                    match_state = "post"
                if crex_payload.get("recent_overs"):
                    crex_recent_overs = crex_payload["recent_overs"]
                if crex_payload.get("crr"):
                    crr_val = crex_payload["crr"]

        # Enrich innings_data dismissals with detailed catch/bowler information from playbyplay
        try:
            url_pbp = f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{league_id}/playbyplay?event={event_id}&limit=500"
            r_pbp = self.session.get(url_pbp, timeout=5)
            if r_pbp.status_code == 200:
                pbp_raw = r_pbp.json()
                p_items = pbp_raw.get("commentary", {}).get("items", [])
                pbp_dism_map = extract_dismissal_map_from_items(p_items)
                if pbp_dism_map and innings_data:
                    for inn in innings_data.values():
                        for b in inn.get("batting", []):
                            p_name = b.get("name", "")
                            cur_dism = str(b.get("dismissal", "")).strip().lower()
                            if cur_dism not in ["not out", "batting", "yet to bat", "retired hurt"] or cur_dism in ["caught", "bowled", "lbw", "out", "run out", "stumped", ""]:
                                enriched = match_player_dismissal(p_name, pbp_dism_map)
                                if enriched:
                                    b["dismissal"] = enriched
                                    b["isNotOut"] = False
        except Exception:
            pass

        is_test_match = bool(
            session_text or
            any(k in str(raw_status_summary).lower() for k in ["day 1", "day 2", "day 3", "day 4", "day 5", "stumps", "tea", "lunch", "test", "4-day", "5-day", "ranji", "trophy", "shield", "championship", "first-class", "fc"]) or
            any(k in str(raw_status_detail).lower() for k in ["day 1", "day 2", "day 3", "day 4", "day 5", "stumps", "tea", "lunch", "test", "4-day", "5-day"])
        )

        # Ensure competitor scores accurately reflect completed innings overs from innings_data
        for idx, comp_obj in enumerate(competitors):
            inn_k = str(idx + 1)
            if inn_k in innings_data and not is_test_match:
                inn_tot = str(innings_data[inn_k].get("total", ""))
                ov_m = re.search(r'\((\d+(?:\.\d+)?\s*ov)\)', inn_tot, re.I)
                if ov_m:
                    cur_sc = comp_obj.get("score", "").strip()
                    if cur_sc and re.match(r'^\d', cur_sc):
                        if "(" not in cur_sc:
                            comp_obj["score"] = f"{cur_sc} {ov_m.group(0)}"
                        elif "target" not in cur_sc:
                            comp_obj["score"] = re.sub(r'\(\d+(?:\.\d+)?\s*ov\)', ov_m.group(0), cur_sc)

        if match_state.lower() in ["post", "final", "completed"]:
            if raw_status_summary and raw_status_summary.lower() not in ["final", "live", "scheduled"]:
                raw_status_detail = raw_status_summary

        # 3. Compute dynamic Lead/Trail and Match Situation summary
        lead_summary = compute_lead_trail_summary(
            innings_data,
            raw_status_summary,
            session_text,
            match_state,
            raw_status_detail,
            competitors
        )

        # Compute Active Innings for Test / Multi-Day matches
        current_innings_info = compute_current_innings_info(
            innings_data,
            header.get("name", ""),
            header.get("description", ""),
            session_text
        )

        # 4. Extract Live Crease & Ball-by-Ball Summary
        live_crease = self._extract_live_crease(league_id, event_id, header, innings_data)
        if crex_payload and crex_payload.get("live_crease"):
            cc = crex_payload["live_crease"]
            if not live_crease or not live_crease.get("hasLiveCrease") or not live_crease.get("batters"):
                live_crease = cc
            elif cc.get("recentDeliveries") and not live_crease.get("recentDeliveries"):
                live_crease["recentDeliveries"] = cc["recentDeliveries"]
        if (not live_crease or not live_crease.get("hasLiveCrease") or not live_crease.get("batters")):
            if web_crease_data and web_crease_data.get("hasLiveCrease"):
                live_crease = web_crease_data
            elif pbp_crease is None:
                _, pbp_crease, pbp_commentary = self._fetch_playbyplay_data(league_id, event_id, header)
            if (not live_crease or not live_crease.get("batters")) and pbp_crease and pbp_crease.get("hasLiveCrease"):
                live_crease = pbp_crease
            elif pbp_crease and pbp_crease.get("recentDeliveries") and not live_crease.get("recentDeliveries"):
                live_crease["recentDeliveries"] = pbp_crease["recentDeliveries"]

        # Sync competitor scores with live multi-innings totals
        if len(competitors) >= 2 and len(innings_data) >= 1:
            for c in competitors:
                multiscore = compute_team_multiscore(c["name"], innings_data, c.get("score", ""))
                if multiscore:
                    c["score"] = multiscore

        for c in competitors:
            if c.get("score"):
                c["score"] = re.sub(r',\s*RR:\s*[\d\.]+', '', str(c["score"]), flags=re.I).strip()

        if crex_payload and crex_payload.get("innings"):
            for inn_v in crex_payload["innings"].values():
                inn_tn = str(inn_v.get("teamName", "")).strip()
                inn_tot = str(inn_v.get("total", "")).strip()
                if not inn_tn or not inn_tot:
                    continue
                for c in competitors:
                    if self._teams_roughly_match(c.get("name", ""), inn_tn, c.get("abbreviation", ""), ""):
                        cur_sc = str(c.get("score", "")).strip()
                        if not cur_sc or "ov" not in cur_sc.lower():
                            c["score"] = inn_tot
            if crex_payload.get("is_completed") and lead_summary:
                m_win = re.match(r'^(.+?)\s+won\b', str(lead_summary).strip(), re.I)
                if m_win:
                    w_txt = m_win.group(1).strip()
                    for c in competitors:
                        if self._teams_roughly_match(c.get("name", ""), w_txt, c.get("abbreviation", ""), ""):
                            c["isWinner"] = True

        # Ensure competitor batting first (1st innings) is at index 0 (Top row)
        if len(competitors) >= 2 and innings_data.get('1'):
            inn1_team = str(innings_data['1'].get('teamName', innings_data['1'].get('team', ''))).strip()
            if inn1_team:
                if is_team_match(inn1_team, competitors[1].get('name', '')) and not is_team_match(inn1_team, competitors[0].get('name', '')):
                    competitors[0], competitors[1] = competitors[1], competitors[0]

        # Process Commentary & Notes
        commentary = self._process_notes(notes_raw)
        if not commentary:
            if pbp_commentary is None:
                _, _, pbp_commentary = self._fetch_playbyplay_data(league_id, event_id, header)
            if pbp_commentary:
                commentary = pbp_commentary

        # Process Squads / Rosters (Playing XI and Full Squad)
        squads = self._process_rosters(rosters_raw, full_squads_raw)
        if crex_payload and crex_payload.get("squads") and (
            not squads or sum(len(s.get("players", [])) + len(s.get("playingXI", [])) for s in squads) == 0
        ):
            squads = crex_payload["squads"]

        # Build comprehensive player photo map, captain map, and wicketkeeper map
        player_photo_map = {}
        captain_names = set()
        wk_names = set()

        for sq in squads:
            for p in sq.get("players", []):
                p_head = p.get("headshot", "")
                p_name = p.get("name", "").strip().lower()
                clean_p = re.sub(r'\s*\([^\)]*\)', '', p_name).strip()

                if p_name:
                    player_photo_map[p_name] = p_head
                    player_photo_map[clean_p] = p_head
                if p.get("shortName"):
                    player_photo_map[p["shortName"].strip().lower()] = p_head

                if p.get("captain"):
                    captain_names.add(p_name)
                    captain_names.add(clean_p)
                if p.get("wicketKeeper"):
                    wk_names.add(p_name)
                    wk_names.add(clean_p)

        # Enrich live crease batters and bowlers with headshots, captain, and wicketkeeper flags
        if live_crease:
            for b in live_crease.get("batters", []):
                raw_n = b.get("name", "")
                clean_n = re.sub(r'\s*\([^\)]*\)', '', raw_n).strip().lower()
                b["headshot"] = player_photo_map.get(clean_n) or player_photo_map.get(raw_n.strip().lower(), "")
                is_c = (clean_n in captain_names) or b.get("isCaptain", False)
                is_wk = (clean_n in wk_names) or b.get("isWicketKeeper", False)
                b["isCaptain"] = is_c
                b["isWicketKeeper"] = is_wk

            if live_crease.get("activeBowler"):
                bw = live_crease["activeBowler"]
                clean_n = re.sub(r'\s*\([^\)]*\)', '', bw.get("name", "")).strip().lower()
                bw["headshot"] = player_photo_map.get(clean_n) or player_photo_map.get(bw.get("name", "").strip().lower(), "")
                bw["isCaptain"] = (clean_n in captain_names) or bw.get("isCaptain", False)
                bw["isWicketKeeper"] = (clean_n in wk_names) or bw.get("isWicketKeeper", False)

            if live_crease.get("partnerBowler"):
                pb = live_crease["partnerBowler"]
                clean_n = re.sub(r'\s*\([^\)]*\)', '', pb.get("name", "")).strip().lower()
                pb["headshot"] = player_photo_map.get(clean_n) or player_photo_map.get(pb.get("name", "").strip().lower(), "")
                pb["isCaptain"] = (clean_n in captain_names) or pb.get("isCaptain", False)
                pb["isWicketKeeper"] = (clean_n in wk_names) or pb.get("isWicketKeeper", False)

        # Enrich innings batting and bowling with headshots, captain, and wicketkeeper flags
        for inn_key, inn in innings_data.items():
            for b in inn.get("batting", []):
                clean_n = re.sub(r'\s*\([^\)]*\)', '', b.get("name", "")).strip().lower()
                b["headshot"] = player_photo_map.get(clean_n) or player_photo_map.get(b.get("name", "").strip().lower(), "")
                b["isCaptain"] = (clean_n in captain_names) or b.get("isCaptain", False)
                b["isWicketKeeper"] = (clean_n in wk_names) or b.get("isWicketKeeper", False)
            for bw in inn.get("bowling", []):
                clean_n = re.sub(r'\s*\([^\)]*\)', '', bw.get("name", "")).strip().lower()
                bw["headshot"] = player_photo_map.get(clean_n) or player_photo_map.get(bw.get("name", "").strip().lower(), "")
                bw["isCaptain"] = (clean_n in captain_names) or bw.get("isCaptain", False)
                bw["isWicketKeeper"] = (clean_n in wk_names) or bw.get("isWicketKeeper", False)

        # Enrich innings with yetToBat (Did Not Bat / Yet to Bat list for Playing 11 visibility)
        def clean_team_stem(name):
            s = str(name).lower()
            s = re.sub(r'\b(1st|2nd|3rd|4th|innings|inning|women|men|xi|2nd|u19|u-19|a\b|team)\b', '', s).strip()
            s_norm = re.sub(r'[^a-z0-9]', '', s)
            abbr_map = {
                'nzone': 'northzone', 'szone': 'southzone', 'czone': 'centralzone', 'ezone': 'eastzone', 'wzone': 'westzone',
                'pak': 'pakistan', 'tha': 'thailand', 'ind': 'india', 'eng': 'england', 'ire': 'ireland', 'sa': 'southafrica',
                'aus': 'australia', 'wi': 'westindies', 'sl': 'srilanka', 'ban': 'bangladesh', 'afg': 'afghanistan', 'zim': 'zimbabwe'
            }
            for k, v in abbr_map.items():
                if k in s_norm:
                    s_norm = s_norm.replace(k, v)
            return s_norm

        def is_same_player(n1, n2):
            t1 = set(re.sub(r'[^a-z0-9 ]', '', n1.lower()).split()) - {'c', 'wk', 'sub', 'captain', 'wicketkeeper'}
            t2 = set(re.sub(r'[^a-z0-9 ]', '', n2.lower()).split()) - {'c', 'wk', 'sub', 'captain', 'wicketkeeper'}
            if not t1 or not t2:
                return False
            return bool(t1 & t2)

        if squads and innings_data:
            # Squad matching using player roster overlap for 100% accuracy
            for inn_key, inn in innings_data.items():
                inn_team = str(inn.get("teamName", ""))
                stem_inn = clean_team_stem(inn_team)
                batted_names = [b.get("name", "") for b in inn.get("batting", []) if b.get("name")]
                bowled_names = [bw.get("name", "") for bw in inn.get("bowling", []) if bw.get("name")]
                
                matching_sq = None
                best_sq = None
                max_batter_overlap = -1
                
                # Check batter overlap with each squad's playingXI and players
                for sq in squads:
                    sq_players = sq.get("playingXI") or sq.get("players", [])
                    overlap = sum(1 for b_name in batted_names if any(is_same_player(b_name, pl.get("name", "")) for pl in sq_players))
                    if overlap > max_batter_overlap:
                        max_batter_overlap = overlap
                        best_sq = sq
                
                if best_sq and max_batter_overlap > 0:
                    matching_sq = best_sq
                else:
                    # If 0 batter overlap (e.g. 2nd innings just started, 0 balls), check bowler overlap
                    # Bowlers belong to opponent squad, so batting squad is the other squad
                    bowler_sq = None
                    max_bowler_overlap = -1
                    for sq in squads:
                        sq_players = sq.get("playingXI") or sq.get("players", [])
                        overlap = sum(1 for bw_name in bowled_names if any(is_same_player(bw_name, pl.get("name", "")) for pl in sq_players))
                        if overlap > max_bowler_overlap:
                            max_bowler_overlap = overlap
                            bowler_sq = sq
                    
                    if bowler_sq and max_bowler_overlap > 0 and len(squads) == 2:
                        matching_sq = squads[1] if bowler_sq is squads[0] else squads[0]
                    else:
                        # Stem matching on cleaned team name
                        for sq in squads:
                            stem_sq = clean_team_stem(sq.get("teamName", ""))
                            if stem_sq and stem_inn and (stem_sq == stem_inn or stem_sq in stem_inn or stem_inn in stem_sq):
                                matching_sq = sq
                                break
                        
                        # Limited overs pairing fallback: If 2 squads and Innings 1 is known, Innings 2 is the opponent squad
                        if not matching_sq and len(squads) == 2:
                            try:
                                k_int = int(inn_key)
                                if k_int == 2 and '1' in innings_data and innings_data['1'].get('teamName'):
                                    inn1_stem = clean_team_stem(innings_data['1'].get('teamName'))
                                    sq0_stem = clean_team_stem(squads[0].get('teamName', ''))
                                    if inn1_stem and sq0_stem and (sq0_stem == inn1_stem or sq0_stem in inn1_stem or inn1_stem in sq0_stem):
                                        matching_sq = squads[1]
                                    else:
                                        matching_sq = squads[0]
                            except Exception:
                                pass
                
                if matching_sq:
                    # Update innings teamName if generic or blank
                    if matching_sq.get("teamName") and (not inn.get("teamName") or "inning" in inn.get("teamName", "").lower() or max_batter_overlap > 0):
                        inn["teamName"] = matching_sq["teamName"]

                    yet_to_bat = []
                    # STRICT RULE: Scorecard yet to bat must ONLY contain Playing 11 players of this team
                    candidate_players = matching_sq.get("playingXI") or matching_sq.get("players", [])
                    if len(candidate_players) > 11:
                        candidate_players = candidate_players[:11]

                    if candidate_players:
                        for pl in candidate_players:
                            pl_name = pl.get("name", "")
                            if not any(is_same_player(b_name, pl_name) for b_name in batted_names):
                                clean_n = re.sub(r'\s*\([^\)]*\)', '', pl_name).strip().lower()
                                hshot = player_photo_map.get(clean_n) or player_photo_map.get(pl_name.lower(), "") or pl.get("headshot", "")
                                yet_to_bat.append({
                                    "id": str(pl.get("id", "")),
                                    "name": pl_name,
                                    "role": pl.get("role", "Player"),
                                    "captain": pl.get("captain", False),
                                    "wicketKeeper": pl.get("wicketKeeper", False),
                                    "isCaptain": pl.get("captain", False),
                                    "isWicketKeeper": pl.get("wicketKeeper", False),
                                    "headshot": hshot
                                })
                        inn["yetToBat"] = yet_to_bat

        # Process News & Match Coverage
        news_raw = raw.get("news", {})
        articles = []
        if isinstance(news_raw, dict):
            articles_list = news_raw.get("articles", [])
        elif isinstance(news_raw, list):
            articles_list = news_raw
        else:
            articles_list = []

        for a in articles_list:
            img_url = ""
            if a.get("images"):
                img_url = a["images"][0].get("url", "")
            articles.append({
                "headline": a.get("headline", ""),
                "description": a.get("description", ""),
                "image": img_url,
                "published": a.get("published", ""),
                "link": a.get("links", {}).get("web", {}).get("href", "")
            })

        # Compute match CRR
        crr_val = live_crease.get("crr", "")
        if not crr_val and innings_data:
            latest_k = str(max([int(k) for k in innings_data.keys()]))
            latest_inn = innings_data[latest_k]
            combined_tot = f"{latest_inn.get('runs', '')} {latest_inn.get('total', '')}".strip()
            crr_val = compute_crr_from_score(combined_tot)
        if not crr_val:
            for c in competitors:
                c_crr = compute_crr_from_score(c.get("score", ""))
                if c_crr:
                    crr_val = c_crr
                    break

        if not live_crease.get("crr") and crr_val:
            live_crease["crr"] = crr_val

        # Accurate Stumps / Day Break check (Trigger ONLY when day's play has ended)
        st_desc = str(status_type.get("description", "")).strip()
        st_det = str(status_type.get("detail", "")).strip()
        st_state = str(status_type.get("state", "")).strip().lower() or match_state

        is_stumps = (
            "stumps" in st_desc.lower() or 
            "stumps" in st_det.lower() or 
            "close of play" in st_desc.lower() or 
            "close of play" in st_det.lower() or
            "end of day" in st_desc.lower()
        ) and st_state == "in"

        day_num = ""
        if status_info.get("dayNumber"):
            day_num = str(status_info.get("dayNumber"))
        if not day_num and session_text:
            dm = re.search(r'day\s*(\d+)', session_text, re.I)
            if dm:
                day_num = dm.group(1)
        if not day_num:
            day_m = re.search(r'day\s*(\d+)', f"{st_desc} {st_det}", re.I)
            if day_m:
                day_num = day_m.group(1)
        if not day_num and is_stumps:
            all_notes = [str(n.get("text", "")) for n in header.get("notes", [])] + [str(n.get("text", "")) for n in notes_raw]
            day_notes = [n for n in all_notes if re.search(r'day\s*(\d+)', n, re.I)]
            if day_notes:
                last_m = re.search(r'day\s*(\d+)', day_notes[-1], re.I)
                if last_m:
                    day_num = last_m.group(1)

        if is_stumps and day_num:
            raw_status_detail = f"DAY {day_num} - STUMPS"
        elif is_stumps:
            raw_status_detail = "STUMPS"
        elif st_state == "in" and "lunch" in st_desc.lower():
            raw_status_detail = f"DAY {day_num} - LUNCH" if day_num else "LUNCH"
        elif st_state == "in" and "tea" in st_desc.lower():
            raw_status_detail = f"DAY {day_num} - TEA" if day_num else "TEA"
        elif st_state == "in" and not is_stumps and ("stumps" in raw_status_detail.lower() or "tea" in raw_status_detail.lower() or "lunch" in raw_status_detail.lower()):
            raw_status_detail = "Live"

        # Build Deep Analytics
        analytics = self._generate_analytics(innings_data, competitors, squads)

        # Test Match Session computation
        is_test_match = bool(
            current_innings_info.get("isTestMatch") or
            (header.get("description") and any(k in header.get("description", "").lower() for k in ["test", "4-day", "5-day", "championship", "shield", "ranji", "trophy"]))
        )
        
        all_notes_list = [str(n.get("text", "") if isinstance(n, dict) else str(n)) for n in (competitions.get("notes", []) or []) + (header.get("notes", []) or []) + (notes_raw or [])]
        active_score_for_session = ""

        # Priority 1: latest innings from innings_data (has full overs e.g. "296-6 (69 Overs)")
        if innings_data:
            inn_keys_int = [int(k) for k in innings_data.keys() if k.isdigit()]
            if inn_keys_int:
                latest_k_int = max(inn_keys_int)
                inn_obj = innings_data[str(latest_k_int)]
                active_score_for_session = str(inn_obj.get("total") or inn_obj.get("runs") or "")

        # Priority 2: competitors score with overs
        if not active_score_for_session or "ov" not in active_score_for_session.lower():
            for c in competitors:
                c_score = str(c.get("score", ""))
                if "ov" in c_score.lower() or "(" in c_score:
                    active_score_for_session = c_score
                    break
        if not active_score_for_session and competitors:
            active_score_for_session = competitors[-1].get("score", "")

        this_session = compute_test_session(all_notes_list, active_score_for_session, crr_val) if is_test_match else ""
        if this_session:
            live_crease["thisSession"] = this_session

        # Process official tournament standings / points table if provided by ESPN
        def _to_safe_int(val, default=0):
            try:
                digits = re.sub(r'[^\d]', '', str(val or ''))
                return int(digits) if digits else default
            except Exception:
                return default

        raw_standings = raw.get("standings", {})
        standings_data = []
        if isinstance(raw_standings, dict) and raw_standings:
            children = raw_standings.get("children", [])
            if children:
                for group in children:
                    if not isinstance(group, dict):
                        continue
                    g_name = group.get("name", "Standings")
                    entries = (group.get("standings") or {}).get("entries", [])
                    group_teams = []
                    for e in entries or []:
                        if not isinstance(e, dict):
                            continue
                        team = e.get("team") or {}
                        stats = {s.get("name"): s.get("displayValue") for s in (e.get("stats") or []) if isinstance(s, dict)}
                        logo = extract_safe_logo(team, team.get("id"))
                        group_teams.append({
                            "pos": _to_safe_int(stats.get("rank")) or len(group_teams) + 1,
                            "team": team.get("displayName", team.get("name", "Team")),
                            "abbr": team.get("abbreviation", ""),
                            "logo": logo,
                            "p": _to_safe_int(stats.get("matchesPlayed") or stats.get("played") or stats.get("gamesPlayed")),
                            "w": _to_safe_int(stats.get("matchesWon") or stats.get("wins")),
                            "l": _to_safe_int(stats.get("matchesLost") or stats.get("losses")),
                            "nr": _to_safe_int(stats.get("noresult")),
                            "pts": _to_safe_int(stats.get("matchPoints") or stats.get("points")),
                            "nrr": str(stats.get("netrr") or stats.get("netRunRate") or "0.000")
                        })
                    if group_teams:
                        standings_data.append({
                            "group": g_name,
                            "teams": group_teams
                        })
            else:
                entries = (raw_standings.get("standings") or {}).get("entries", [])
                flat_teams = []
                for e in entries or []:
                    if not isinstance(e, dict):
                        continue
                    team = e.get("team") or {}
                    stats = {s.get("name"): s.get("displayValue") for s in (e.get("stats") or []) if isinstance(s, dict)}
                    logo = extract_safe_logo(team, team.get("id"))
                    flat_teams.append({
                        "pos": _to_safe_int(stats.get("rank")) or len(flat_teams) + 1,
                        "team": team.get("displayName", team.get("name", "Team")),
                        "abbr": team.get("abbreviation", ""),
                        "logo": logo,
                        "p": _to_safe_int(stats.get("matchesPlayed") or stats.get("played")),
                        "w": _to_safe_int(stats.get("matchesWon") or stats.get("wins")),
                        "l": _to_safe_int(stats.get("matchesLost") or stats.get("losses")),
                        "nr": _to_safe_int(stats.get("noresult")),
                        "pts": _to_safe_int(stats.get("matchPoints") or stats.get("points")),
                        "nrr": str(stats.get("netrr") or stats.get("netRunRate") or "0.000")
                    })
                if flat_teams:
                    standings_data.append({
                        "group": raw_standings.get("name", "Standings"),
                        "teams": flat_teams
                    })

        # Extract Player of the Match & Player of the Series/Tournament (featuredAthletes / notes / top performer)
        player_of_the_match = None
        player_of_the_series = None
        featured_athletes = status_info.get("featuredAthletes", [])
        for fa in featured_athletes or []:
            if not isinstance(fa, dict):
                continue
            d_name = str(fa.get("displayName", "")).lower()
            f_name = str(fa.get("name", "")).lower()
            ath = fa.get("athlete") or {}
            t_info = fa.get("team") or {}
            p_id = str(ath.get("id", ""))
            p_name = ath.get("displayName", ath.get("name", "Player"))
            headshot_url = ath.get("headshot", {}).get("href", "") if isinstance(ath.get("headshot"), dict) else str(ath.get("headshot") or "")
            team_logo_url = extract_safe_logo(t_info)

            # Check Player of the Series / Tournament
            if not player_of_the_series and any(k in d_name or k in f_name for k in ["series", "tournament", "pots", "pott"]):
                player_of_the_series = {
                    "id": p_id,
                    "name": p_name,
                    "shortName": ath.get("shortName", p_name.split()[-1] if p_name else ""),
                    "headshot": headshot_url or player_photo_map.get(p_name.lower(), ""),
                    "teamId": str(t_info.get("id", "")),
                    "teamName": t_info.get("name", t_info.get("displayName", "")),
                    "teamLogo": team_logo_url,
                    "title": fa.get("displayName", "Player of the Series")
                }

            # Check Player of the Match
            elif not player_of_the_match and any(k in d_name or k in f_name for k in ["match", "potm"]):
                perf_parts = []
                for inn in innings_data.values():
                    for b in inn.get("batting", []):
                        if (p_id and str(b.get("id")) == p_id) or is_same_player(b.get("name", ""), p_name):
                            r = b.get("runs", "")
                            bl = b.get("balls", "")
                            not_out = "*" if b.get("isNotOut") else ""
                            if r != "":
                                perf_parts.append(f"{r}{not_out} ({bl}b)" if bl else f"{r}{not_out}")
                            break
                    for bw in inn.get("bowling", []):
                        if (p_id and str(bw.get("id")) == p_id) or is_same_player(bw.get("name", ""), p_name):
                            wk = bw.get("wickets", "")
                            rn = bw.get("runs", "")
                            if wk != "" and (wk != "0" or rn != ""):
                                perf_parts.append(f"{wk}/{rn}")
                            break

                player_of_the_match = {
                    "id": p_id,
                    "name": p_name,
                    "shortName": ath.get("shortName", p_name.split()[-1] if p_name else ""),
                    "headshot": headshot_url or player_photo_map.get(p_name.lower(), ""),
                    "teamId": str(t_info.get("id", "")),
                    "teamName": t_info.get("name", t_info.get("displayName", "")),
                    "teamLogo": team_logo_url,
                    "title": fa.get("displayName", "Player of the Match"),
                    "performance": " & ".join(perf_parts)
                }

        if not player_of_the_match or not player_of_the_series:
            for note in all_notes_list:
                txt = note.get("text", "") if isinstance(note, dict) else str(note)
                if not player_of_the_match:
                    m_potm = re.search(r"(?:player|man)\s+of\s+the\s+match\s*[:-]\s*([A-Za-z\s\.\'\-]+)", txt, re.I)
                    if m_potm:
                        p_name = m_potm.group(1).strip()
                        perf_parts = []
                        p_clean = p_name.lower()
                        for inn in innings_data.values():
                            for b in inn.get("batting", []):
                                if is_same_player(b.get("name", ""), p_name):
                                    r = b.get("runs", "")
                                    bl = b.get("balls", "")
                                    not_out = "*" if b.get("isNotOut") else ""
                                    if r != "":
                                        perf_parts.append(f"{r}{not_out} ({bl}b)" if bl else f"{r}{not_out}")
                                    break
                            for bw in inn.get("bowling", []):
                                if is_same_player(bw.get("name", ""), p_name):
                                    wk = bw.get("wickets", "")
                                    rn = bw.get("runs", "")
                                    if wk != "":
                                        perf_parts.append(f"{wk}/{rn}")
                                    break
                        player_of_the_match = {
                            "id": "",
                            "name": p_name,
                            "shortName": p_name.split()[-1] if p_name else "",
                            "headshot": player_photo_map.get(p_clean, ""),
                            "teamId": "",
                            "teamName": "",
                            "teamLogo": "",
                            "title": "Player of the Match",
                            "performance": " & ".join(perf_parts)
                        }
                if not player_of_the_series:
                    m_pots = re.search(r"(?:player|man)\s+of\s+the\s+(series|tournament)\s*[:-]\s*([A-Za-z\s\.\'\-]+)", txt, re.I)
                    if m_pots:
                        award_name = m_pots.group(1).capitalize()
                        p_name = m_pots.group(2).strip()
                        p_clean = p_name.lower()
                        player_of_the_series = {
                            "id": "",
                            "name": p_name,
                            "shortName": p_name.split()[-1] if p_name else "",
                            "headshot": player_photo_map.get(p_clean, ""),
                            "teamId": "",
                            "teamName": "",
                            "teamLogo": "",
                            "title": f"Player of the {award_name}"
                        }

        if not player_of_the_match and match_state in ["post", "final", "completed"]:
            winner_c = next((c for c in competitors if c.get("isWinner")), None)

            def find_comp_for_team(t_str):
                t_str_lower = str(t_str).lower().strip()
                t_str_clean = re.sub(r'[^a-z0-9]', '', t_str_lower)
                tokens = set(re.split(r'[^a-z0-9]+', t_str_lower))
                for c in competitors:
                    cn = re.sub(r'[^a-z0-9]', '', c.get("name", "").lower())
                    ca = str(c.get("abbr", "")).lower().strip()
                    if cn and (cn == t_str_clean or (len(cn) > 4 and cn in t_str_clean)):
                        return c
                    if ca and (ca in tokens or ca == t_str_clean):
                        return c
                return None

            player_pool = {}
            for inn in innings_data.values():
                inn_team = str(inn.get("teamName", "")).strip()
                inn_comp = find_comp_for_team(inn_team)
                is_inn_winner = bool(inn_comp and inn_comp.get("isWinner"))
                opp_comp = next((c for c in competitors if c != inn_comp), None) if inn_comp else None
                is_bowl_winner = bool(opp_comp and opp_comp.get("isWinner"))

                for b in inn.get("batting", []):
                    b_name = b.get("name", "").strip()
                    if not b_name:
                        continue
                    b_hs = b.get("headshot", "") or player_photo_map.get(b_name.lower(), "")
                    b_id = str(b.get("id", ""))
                    if not b_id and b_hs:
                        m_id = re.search(r'/(\d+)\.png', b_hs)
                        if m_id:
                            b_id = m_id.group(1)
                    pkey = b_id or b_name.lower()
                    if pkey not in player_pool:
                        p_team_c = inn_comp or winner_c
                        player_pool[pkey] = {
                            "id": b_id,
                            "name": b_name,
                            "shortName": b_name.split()[-1],
                            "headshot": b_hs or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{b_id}.png" if b_id else "https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png"),
                            "teamId": str(p_team_c.get("id", "")) if p_team_c else "",
                            "teamName": p_team_c.get("name", inn_team) if p_team_c else inn_team,
                            "teamLogo": p_team_c.get("logo", "") if p_team_c else "",
                            "runs": 0,
                            "bat_perfs": [],
                            "wkts": 0,
                            "bowl_runs": 0,
                            "bowl_perfs": [],
                            "is_winner": is_inn_winner
                        }
                    try:
                        r_val = int(b.get("runs") or 0)
                        bl_val = b.get("balls", "")
                        not_out = "*" if b.get("isNotOut") else ""
                        player_pool[pkey]["runs"] += r_val
                        if r_val > 0 or bl_val:
                            player_pool[pkey]["bat_perfs"].append(f"{r_val}{not_out}" + (f" ({bl_val}b)" if bl_val else ""))
                    except Exception:
                        pass

                for bw in inn.get("bowling", []):
                    bw_name = bw.get("name", "").strip()
                    if not bw_name:
                        continue
                    bw_hs = bw.get("headshot", "") or player_photo_map.get(bw_name.lower(), "")
                    bw_id = str(bw.get("id", ""))
                    if not bw_id and bw_hs:
                        m_id = re.search(r'/(\d+)\.png', bw_hs)
                        if m_id:
                            bw_id = m_id.group(1)
                    pkey = bw_id or bw_name.lower()
                    if pkey not in player_pool:
                        bw_team_c = opp_comp or (next((c for c in competitors if not c.get("isWinner")), None) if not is_bowl_winner else winner_c)
                        player_pool[pkey] = {
                            "id": bw_id,
                            "name": bw_name,
                            "shortName": bw_name.split()[-1],
                            "headshot": bw_hs or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{bw_id}.png" if bw_id else "https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png"),
                            "teamId": str(bw_team_c.get("id", "")) if bw_team_c else "",
                            "teamName": bw_team_c.get("name", "") if bw_team_c else "",
                            "teamLogo": bw_team_c.get("logo", "") if bw_team_c else "",
                            "runs": 0,
                            "bat_perfs": [],
                            "wkts": 0,
                            "bowl_runs": 0,
                            "bowl_perfs": [],
                            "is_winner": is_bowl_winner
                        }
                    try:
                        w_val = int(bw.get("wickets") or 0)
                        rn_val = int(bw.get("runs") or 0)
                        player_pool[pkey]["wkts"] += w_val
                        player_pool[pkey]["bowl_runs"] += rn_val
                        if w_val > 0 or rn_val > 0:
                            player_pool[pkey]["bowl_perfs"].append(f"{w_val}/{rn_val}")
                    except Exception:
                        pass

            ranked = []
            for p in player_pool.values():
                r = p["runs"]
                w = p["wkts"]
                br = p["bowl_runs"]
                score = (r * 1.0) + (w * 25.0) - (br * 0.05)
                if r >= 100: score += 40
                elif r >= 50: score += 20
                if w >= 5: score += 45
                elif w >= 3: score += 20
                if p["is_winner"]:
                    score *= 1.4

                perf_list = []
                if p["bat_perfs"]:
                    perf_list.append(" & ".join(p["bat_perfs"]))
                if p["bowl_perfs"]:
                    perf_list.append(" & ".join(p["bowl_perfs"]))

                ranked.append((score, {
                    "id": p["id"],
                    "name": p["name"],
                    "shortName": p["shortName"],
                    "headshot": p["headshot"] or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{p['id']}.png" if p["id"] else "https://a.espncdn.com/i/headshots/cricket/players/default-player-logo-500.png"),
                    "teamId": p["teamId"],
                    "teamName": p["teamName"],
                    "teamLogo": p["teamLogo"],
                    "title": "Player of the Match",
                    "performance": " • ".join(perf_list)
                }))

            if not player_of_the_match and ranked:
                ranked.sort(key=lambda x: x[0], reverse=True)
                player_of_the_match = ranked[0][1]

        # Extract Toss info from notes or lead_summary
        toss_info = ""
        toss_candidates = (competitions.get("notes", []) or []) + (header.get("notes", []) or []) + (notes_raw or [])
        for note in toss_candidates:
            note_txt = note.get("text", "") if isinstance(note, dict) else str(note)
            note_type = note.get("type", "") if isinstance(note, dict) else ""
            if note_type == "toss" or any(k in note_txt.lower() for k in ["won the toss", "opted to", "elected to", "toss:"]):
                toss_info = note_txt
                break
        if not toss_info and lead_summary and any(k in lead_summary.lower() for k in ["won the toss", "elected to", "opted to", "toss:"]):
            toss_info = lead_summary
        if toss_info:
            toss_info = re.sub(r'\s+,', ',', toss_info).strip()

        series_title = header.get("season", {}).get("displayName") or header.get("series", {}).get("name") or ""
        if not series_title:
            desc_val = header.get("description", "")
            tour_m = re.search(r'([A-Za-z\s]+?\btour\s+of\s+[A-Za-z]+)(?:\s+at\b|\,|$)', desc_val, re.I)
            if tour_m:
                series_title = tour_m.group(1).strip()
                yr_m = re.search(r'20\d\d', desc_val)
                if yr_m:
                    series_title += f", {yr_m.group(0)}"
            else:
                series_title = header.get("name", "Cricket Series")

        result = {
            "matchId": event_id,
            "leagueId": league_id,
            "leagueName": series_title,
            "seriesName": series_title,
            "title": header.get("name", "Cricket Match"),
            "shortName": header.get("shortName", ""),
            "description": header.get("description", ""),
            "location": game_info.get("venue", {}).get("fullName", header.get("location", "")),
            "city": game_info.get("venue", {}).get("address", {}).get("city", ""),
            "date": competitions.get("date") or header.get("date") or "",
            "state": match_state,
            "statusDetail": raw_status_detail,
            "leadSummary": lead_summary,
            "toss": toss_info,
            "currentInnings": current_innings_info,
            "session": session_text,
            "isTestMatch": is_test_match,
            "thisSession": this_session,
            "notes": all_notes_list,
            "crr": crr_val,
            "competitors": competitors,
            "innings": innings_data,
            "liveCrease": live_crease,
            "commentary": commentary,
            "squads": squads,
            "standings": standings_data,
            "news": articles,
            "analytics": analytics,
            "odds": odds_raw,
            "leaders": leaders_raw,
            "playerOfTheMatch": player_of_the_match,
            "playerOfTheSeries": player_of_the_series,
            "lastUpdated": time.strftime("%Y-%m-%d %H:%M:%S")
        }

        # Fetch detailed Last 3-4 Overs ball-by-ball (strictly scoped by event_id to prevent cross-match leaks!)
        cached_pbp = getattr(self, '_cached_playbyplay_items', None)
        pbp_raw_items = cached_pbp.get("items") if (isinstance(cached_pbp, dict) and str(cached_pbp.get("event_id")) == str(event_id)) else None
        recent_overs = self._fetch_recent_overs(league_id, event_id, items=pbp_raw_items)
        if recent_overs:
            if isinstance(result.get("liveCrease"), dict):
                result["liveCrease"]["recentOvers"] = recent_overs
            result["recentOvers"] = recent_overs
        elif crex_recent_overs:
            if isinstance(result.get("liveCrease"), dict):
                result["liveCrease"]["recentOvers"] = crex_recent_overs
            result["recentOvers"] = crex_recent_overs
        
        # Ensure liveCrease.recentDeliveries is synced with the latest deliveries
        if isinstance(result.get("liveCrease"), dict) and recent_overs:
            if not result["liveCrease"].get("recentDeliveries"):
                flat_delivs = []
                for o_idx, o in enumerate(recent_overs):
                    if o_idx > 0:
                        flat_delivs.append("|")
                    for b in o.get("balls", []):
                        flat_delivs.append(b.get("symbol", "0"))
                result["liveCrease"]["recentDeliveries"] = flat_delivs

        # Final safety verification: ensure all innings have accurate extras, runs, wickets, and overs
        for inn in innings_data.values():
            cur_ext = str(inn.get("extras", "")).strip()
            if cur_ext.startswith("("):
                nums = re.findall(r'\d+', cur_ext)
                if nums:
                    ext_sum = sum(int(n) for n in nums)
                    inn["extras"] = f"{ext_sum} {cur_ext}"
            elif re.match(r'^\d+\(', cur_ext):
                inn["extras"] = re.sub(r'^(\d+)\(', r'\1 (', cur_ext)
            elif not cur_ext or cur_ext == "0":
                # NEVER calculate total - batters for live/in-progress innings or if difference exceeds realistic threshold
                tot_wkts_s = str(inn.get("wickets", ""))
                is_all_out = (tot_wkts_s == "10" or len(inn.get("fow", [])) >= 10)
                if is_all_out:
                    b_sum = sum(int(b.get("runs", 0)) for b in inn.get("batting", []) if str(b.get("runs", "")).isdigit())
                    tot_s = str(inn.get("runs", "") or inn.get("total", ""))
                    m_tot = re.search(r"^(\d+)", tot_s)
                    if m_tot:
                        tot_n = int(m_tot.group(1))
                        diff = tot_n - b_sum
                        if 0 < diff <= 35:
                            inn["extras"] = str(diff)
                        else:
                            inn["extras"] = "0"
                else:
                    inn["extras"] = "0"

            tot_str = str(inn.get("total", ""))
            if inn.get("wickets") is None or not str(inn.get("wickets", "")).strip():
                wm = re.search(r'/\s*(\d+)', tot_str)
                if wm:
                    inn["wickets"] = wm.group(1)
                elif inn.get("fow"):
                    inn["wickets"] = str(len(inn["fow"]))
            if inn.get("overs") is None or not str(inn.get("overs", "")).strip():
                om = re.search(r'\((\d+(?:\.\d+)?)\s*ov', tot_str, re.I)
                if om:
                    inn["overs"] = om.group(1)
            if inn.get("runs") is None or not str(inn.get("runs", "")).strip():
                rm = re.search(r'^(\d+)', tot_str)
                if rm:
                    inn["runs"] = rm.group(1)

        result["winProbability"] = compute_win_probability(result)

        self._set_cached(cache_key, result)
        return result

    def _fetch_recent_overs(self, league_id: str, event_id: str, items: List[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
        """Fetch ball-by-ball entries for the latest 3-4 overs from ESPN play-by-play API."""
        try:
            if not items:
                items = []
                for period in [1, 2, 3, 4]:
                    url_pbp = f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{league_id}/playbyplay?event={event_id}&period={period}&limit=500"
                    try:
                        r = self.session.get(url_pbp, timeout=5)
                        if r.status_code == 200:
                            p_items = r.json().get("commentary", {}).get("items", [])
                            if p_items:
                                items.extend(p_items)
                            elif period >= 2:
                                break
                        elif period >= 2:
                            break
                    except Exception:
                        if period >= 2:
                            break

                if not items:
                    try:
                        url_pbp = f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{league_id}/playbyplay?event={event_id}&limit=500"
                        r = self.session.get(url_pbp, timeout=5)
                        if r.status_code == 200:
                            items = r.json().get("commentary", {}).get("items", [])
                    except Exception:
                        pass

            if not items:
                return []

            # Group items by innings number and choose the latest active innings
            inn_dict = {}
            for it in items:
                inn_n = str(it.get("innings", {}).get("number", 1))
                inn_dict.setdefault(inn_n, []).append(it)

            latest_inn_n = str(max([int(k) for k in inn_dict.keys()])) if inn_dict else "1"
            latest_items = inn_dict.get(latest_inn_n, items)

            overs_dict = {}
            for it in latest_items:
                ov_obj = it.get("over", {})
                ov_num = ov_obj.get("number")
                if not ov_num and "actual" in ov_obj:
                    try:
                        ov_num = int(float(ov_obj["actual"])) + 1
                    except Exception:
                        ov_num = None
                if not ov_num:
                    continue

                if ov_num not in overs_dict:
                    bwl = it.get("bowler", {}).get("athlete", {}).get("displayName") or it.get("bowler", {}).get("athlete", {}).get("shortName") or "Bowler"
                    overs_dict[ov_num] = {
                        "overNumber": ov_num,
                        "bowler": bwl,
                        "balls": [],
                        "totalRuns": 0,
                        "totalWickets": 0
                    }

                short_t = str(it.get("shortText", "")).strip()
                full_t = str(it.get("text", "")).strip()
                ptype = str(it.get("playType", {}).get("description", "")).lower()
                is_wkt = bool(it.get("dismissal", {}).get("dismissal", False)) or "OUT" in short_t or "wicket" in ptype

                raw_sv = it.get("scoreValue")
                runs = 0
                if raw_sv is not None:
                    try:
                        runs = int(raw_sv)
                    except Exception:
                        runs = 0

                # Check shortText if scoreValue was missing or 0
                if runs == 0 and not is_wkt:
                    if "FOUR" in short_t or "four" in ptype:
                        runs = 4
                    elif "SIX" in short_t or "six" in ptype:
                        runs = 6
                    else:
                        m_r = re.search(r'(\d+)\s+runs?', short_t, re.I)
                        if m_r:
                            runs = int(m_r.group(1))

                symbol = str(runs)
                if is_wkt:
                    symbol = "W"
                elif "wide" in ptype or "wd" in short_t.lower() or "wide" in short_t.lower():
                    w_m = re.search(r'(\d+)\s+wide', short_t, re.I)
                    w_runs = int(w_m.group(1)) if w_m else (runs if runs > 0 else 1)
                    symbol = f"{w_runs}wd" if w_runs > 1 else "wd"
                elif "no ball" in ptype or "nb" in short_t.lower() or "no ball" in short_t.lower():
                    nb_m = re.search(r'(\d+)\s+no\s*ball', short_t, re.I)
                    nb_runs = int(nb_m.group(1)) if nb_m else (runs if runs > 0 else 1)
                    symbol = f"{nb_runs}nb" if nb_runs > 1 else "nb"
                elif runs == 0:
                    symbol = "0"
                elif runs in [1, 2, 3, 4, 5, 6, 7]:
                    symbol = str(runs)

                overs_dict[ov_num]["balls"].append({
                    "ballNumber": ov_obj.get("ball", len(overs_dict[ov_num]["balls"]) + 1),
                    "actual": ov_obj.get("actual"),
                    "symbol": symbol,
                    "runs": runs,
                    "isWicket": is_wkt,
                    "shortText": short_t,
                    "text": full_t
                })
                overs_dict[ov_num]["totalRuns"] += runs
                if is_wkt:
                    overs_dict[ov_num]["totalWickets"] += 1

            sorted_keys = sorted(overs_dict.keys())
            last_keys = sorted_keys[-4:] if len(sorted_keys) >= 4 else sorted_keys

            res = []
            for k in last_keys:
                o = overs_dict[k]
                w_text = f", {o['totalWickets']} wkt" if o['totalWickets'] == 1 else (f", {o['totalWickets']} wkts" if o['totalWickets'] > 1 else "")
                o["summary"] = f"{o['totalRuns']} runs{w_text}"
                res.append(o)
            return res
        except Exception:
            return []

    def _fetch_playbyplay_data(self, league_id: str, event_id: str, header: Dict[str, Any] = None) -> tuple[Dict[str, Any], Dict[str, Any], List[Dict[str, Any]]]:
        """Extract full scorecard, live crease, and commentary timeline from ESPN playbyplay feed."""
        items = []
        for period in [1, 2, 3, 4]:
            url = f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{league_id}/playbyplay?event={event_id}&period={period}&limit=500"
            try:
                r = self.session.get(url, timeout=6)
                if r.status_code == 200:
                    data = r.json()
                    p_items = data.get("commentary", {}).get("items", [])
                    if p_items:
                        items.extend(p_items)
                    else:
                        if period >= 2:
                            break
                else:
                    if period >= 2:
                        break
            except Exception:
                if period >= 2:
                    break

        if not items:
            try:
                url = f"https://site.web.api.espn.com/apis/site/v2/sports/cricket/{league_id}/playbyplay?event={event_id}&limit=500"
                r = self.session.get(url, timeout=6)
                if r.status_code == 200:
                    data = r.json()
                    items = data.get("commentary", {}).get("items", [])
            except Exception:
                pass

        if not items:
            self._cached_playbyplay_items = None
            return {}, {}, []

        self._cached_playbyplay_items = {"event_id": str(event_id), "items": items}

        innings_dict = {}
        for item in items:
            inn = item.get("innings", {})
            inn_num = str(inn.get("number", 1))
            if inn_num not in innings_dict:
                innings_dict[inn_num] = []
            innings_dict[inn_num].append(item)

        innings_data = {}
        latest_inn_num = str(max([int(k) for k in innings_dict.keys()]))

        # Accurately resolve batting competitor for each innings using linescore periods, playbyplay team events, and toss
        comps_raw = []
        if header:
            comps_raw = header.get("competitions", [{}])[0].get("competitors", [])

        def resolve_competitor_for_innings(inn_num_val: str, pbp_items: List[Dict[str, Any]]) -> tuple[Optional[Dict[str, Any]], str]:
            inn_int = int(inn_num_val)
            # Priority 1: Match competitor whose linescores contain this period AND isBatting is True!
            if comps_raw:
                for c in comps_raw:
                    for ls in c.get("linescores", []):
                        if int(ls.get("period", 0)) == inn_int and ls.get("isBatting") is True:
                            return c, c.get("team", {}).get("displayName", "")
                
                # Priority 1b: Competitor whose linescore for this period has runs > 0 or wickets > 0 (and isBatting is not False)
                for c in comps_raw:
                    for ls in c.get("linescores", []):
                        if int(ls.get("period", 0)) == inn_int and ls.get("isBatting") is not False:
                            if (ls.get("runs") is not None and int(ls.get("runs", 0)) > 0) or (ls.get("wickets") is not None and int(ls.get("wickets", 0)) > 0):
                                return c, c.get("team", {}).get("displayName", "")

            # Priority 2: In play-by-play items, check batting team ID or name frequency
            team_counts = {}
            for it in pbp_items:
                t_obj = it.get("team", {})
                t_id = str(t_obj.get("id", ""))
                t_name = str(t_obj.get("displayName", ""))
                if t_id:
                    team_counts[t_id] = team_counts.get(t_id, 0) + 1
                elif t_name:
                    team_counts[t_name] = team_counts.get(t_name, 0) + 1
            if team_counts:
                top_id = max(team_counts, key=team_counts.get)
                for c in comps_raw:
                    c_tid = str(c.get("team", {}).get("id", c.get("id", "")))
                    c_name = str(c.get("team", {}).get("displayName", ""))
                    if (top_id and top_id == c_tid) or (top_id and top_id == c_name):
                        return c, c_name

            # Priority 3: Last item team in commentary
            if pbp_items:
                last_t = pbp_items[-1].get("team", {})
                last_name = last_t.get("displayName", "")
                if last_name:
                    for c in comps_raw:
                        c_name = c.get("team", {}).get("displayName", "")
                        if clean_team_stem(c_name) == clean_team_stem(last_name):
                            return c, c_name
                    return None, last_name

            # Priority 4: Toss information
            if comps_raw and len(comps_raw) >= 2 and header:
                comp_info = header.get("competitions", [{}])[0]
                notes_text = " ".join([n.get("text", "") for n in comp_info.get("notes", [])]).lower()
                c0 = comps_raw[0]
                c1 = comps_raw[1]
                t0_name = c0.get("team", {}).get("displayName", "").lower()
                t1_name = c1.get("team", {}).get("displayName", "").lower()

                first_bat_comp = None
                if "toss" in notes_text:
                    if t0_name and t0_name in notes_text:
                        if any(w in notes_text for w in ["elected to bat", "opted to bat", "chose to bat"]):
                            first_bat_comp = c0
                        elif any(w in notes_text for w in ["elected to field", "opted to field", "chose to field", "elected to bowl", "opted to bowl", "chose to bowl"]):
                            first_bat_comp = c1
                    elif t1_name and t1_name in notes_text:
                        if any(w in notes_text for w in ["elected to bat", "opted to bat", "chose to bat"]):
                            first_bat_comp = c1
                        elif any(w in notes_text for w in ["elected to field", "opted to field", "chose to field", "elected to bowl", "opted to bowl", "chose to bowl"]):
                            first_bat_comp = c0

                if first_bat_comp:
                    second_bat_comp = c1 if first_bat_comp is c0 else c0
                    target_comp = first_bat_comp if (inn_int % 2 == 1) else second_bat_comp
                    return target_comp, target_comp.get("team", {}).get("displayName", "")

            # Priority 5: Alternating innings in a match
            if comps_raw and len(comps_raw) >= 2:
                target_comp = comps_raw[0] if (inn_int % 2 == 1) else comps_raw[1]
                return target_comp, target_comp.get("team", {}).get("displayName", "")

            return None, ""

        for inn_num, p_items in innings_dict.items():
            last_item = p_items[-1]
            inn_info = last_item.get("innings", {})
            
            comp_for_inn, team_name = resolve_competitor_for_innings(inn_num, p_items)
            if not team_name:
                team_name = last_item.get("team", {}).get("displayName", "")

            batters_map = {}
            bowlers_map = {}
            fow = []
            batters_order = []
            bowlers_order = []

            for it in p_items:
                # Check dismissal
                d = it.get("dismissal", {})
                if d and d.get("dismissal"):
                    b_ath = d.get("batsman", {}).get("athlete", {})
                    b_name = b_ath.get("displayName") or b_ath.get("name") or ""
                    d_text = d.get("text", "out")
                    w_runs = it.get("innings", {}).get("runs", 0)
                    w_num = len(fow) + 1
                    ov_num = it.get("over", {}).get("number", 0)
                    ov_ball = it.get("over", {}).get("ball", 0)
                    w_ov = f"{ov_num}.{ov_ball}"
                    fow.append({
                        "wicketNumber": w_num,
                        "wicket": f"{w_num}th" if w_num > 3 else ["1st", "2nd", "3rd"][w_num - 1],
                        "player": b_name,
                        "dismissal": d_text,
                        "runs": str(w_runs),
                        "score": f"{w_runs}/{w_num}",
                        "overs": w_ov
                    })
                    if b_name:
                        if b_name in batters_map:
                            batters_map[b_name]["dismissal"] = d_text
                            batters_map[b_name]["isOut"] = True
                        else:
                            batters_map[b_name] = {"id": str(b_ath.get("id", "")), "headshot": "", "name": b_name, "runs": str(it.get("batsman", {}).get("totalRuns", "0")), "balls": str(it.get("batsman", {}).get("faced", "0")), "fours": "0", "sixes": "0", "dismissal": d_text, "isOut": True}
                            batters_order.append(b_name)

                b1 = it.get("batsman", {})
                if b1 and b1.get("athlete", {}).get("displayName"):
                    name = b1["athlete"]["displayName"]
                    pid = str(b1["athlete"].get("id", ""))
                    hshot = b1["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{pid}.png" if pid else "")
                    if name not in batters_map:
                        batters_map[name] = {"id": pid, "headshot": hshot, "name": name, "runs": "0", "balls": "0", "fours": "0", "sixes": "0", "dismissal": "not out", "isOut": False}
                        batters_order.append(name)
                    batters_map[name]["runs"] = str(b1.get("totalRuns", b1.get("runs", batters_map[name]["runs"])))
                    batters_map[name]["balls"] = str(b1.get("faced", batters_map[name]["balls"]))
                    batters_map[name]["fours"] = str(b1.get("fours", batters_map[name]["fours"]))
                    batters_map[name]["sixes"] = str(b1.get("sixes", batters_map[name]["sixes"]))
                    if pid and not batters_map[name].get("id"):
                        batters_map[name]["id"] = pid
                        batters_map[name]["headshot"] = hshot

                b2 = it.get("otherBatsman", {})
                if b2 and b2.get("athlete", {}).get("displayName"):
                    name = b2["athlete"]["displayName"]
                    pid = str(b2["athlete"].get("id", ""))
                    hshot = b2["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{pid}.png" if pid else "")
                    if name not in batters_map:
                        batters_map[name] = {"id": pid, "headshot": hshot, "name": name, "runs": "0", "balls": "0", "fours": "0", "sixes": "0", "dismissal": "not out", "isOut": False}
                        batters_order.append(name)
                    batters_map[name]["runs"] = str(b2.get("totalRuns", b2.get("runs", batters_map[name]["runs"])))
                    batters_map[name]["balls"] = str(b2.get("faced", batters_map[name]["balls"]))
                    batters_map[name]["fours"] = str(b2.get("fours", batters_map[name]["fours"]))
                    batters_map[name]["sixes"] = str(b2.get("sixes", batters_map[name]["sixes"]))
                    if pid and not batters_map[name].get("id"):
                        batters_map[name]["id"] = pid
                        batters_map[name]["headshot"] = hshot

                bw1 = it.get("bowler", {})
                if bw1 and bw1.get("athlete", {}).get("displayName"):
                    name = bw1["athlete"]["displayName"]
                    pid = str(bw1["athlete"].get("id", ""))
                    hshot = bw1["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{pid}.png" if pid else "")
                    if name not in bowlers_map:
                        bowlers_map[name] = {"id": pid, "headshot": hshot, "name": name, "overs": "0", "maidens": "0", "runs": "0", "wickets": "0", "economy": "0.00"}
                        bowlers_order.append(name)
                    bowlers_map[name]["overs"] = str(bw1.get("overs", bowlers_map[name]["overs"]))
                    bowlers_map[name]["maidens"] = str(bw1.get("maidens", bowlers_map[name]["maidens"]))
                    bowlers_map[name]["runs"] = str(bw1.get("conceded", bowlers_map[name]["runs"]))
                    bowlers_map[name]["wickets"] = str(bw1.get("wickets", bowlers_map[name]["wickets"]))
                    if pid and not bowlers_map[name].get("id"):
                        bowlers_map[name]["id"] = pid
                        bowlers_map[name]["headshot"] = hshot

                bw2 = it.get("otherBowler", {})
                if bw2 and bw2.get("athlete", {}).get("displayName"):
                    name = bw2["athlete"]["displayName"]
                    pid = str(bw2["athlete"].get("id", ""))
                    hshot = bw2["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{pid}.png" if pid else "")
                    if name not in bowlers_map:
                        bowlers_map[name] = {"id": pid, "headshot": hshot, "name": name, "overs": "0", "maidens": "0", "runs": "0", "wickets": "0", "economy": "0.00"}
                        bowlers_order.append(name)
                    bowlers_map[name]["overs"] = str(bw2.get("overs", bowlers_map[name]["overs"]))
                    bowlers_map[name]["maidens"] = str(bw2.get("maidens", bowlers_map[name]["maidens"]))
                    bowlers_map[name]["runs"] = str(bw2.get("conceded", bowlers_map[name]["runs"]))
                    bowlers_map[name]["wickets"] = str(bw2.get("wickets", bowlers_map[name]["wickets"]))
                    if pid and not bowlers_map[name].get("id"):
                        bowlers_map[name]["id"] = pid
                        bowlers_map[name]["headshot"] = hshot

            batting_list = []
            for name in batters_order:
                b = batters_map[name]
                try:
                    r_val = float(b["runs"])
                    b_val = float(b["balls"])
                    sr_val = round((r_val / b_val) * 100, 2) if b_val > 0 else 0.0
                except Exception:
                    sr_val = 0.0
                batting_list.append({
                    "id": b.get("id", ""),
                    "headshot": b.get("headshot", ""),
                    "name": b["name"],
                    "dismissal": b["dismissal"],
                    "runs": b["runs"],
                    "balls": b["balls"],
                    "fours": b["fours"],
                    "sixes": b["sixes"],
                    "strikeRate": f"{sr_val:.2f}" if sr_val else "0.00",
                    "isNotOut": not b["isOut"]
                })

            bowling_list = []
            for name in bowlers_order:
                bw = bowlers_map[name]
                try:
                    ov_f = float(bw["overs"])
                    r_f = float(bw["runs"])
                    full_ov = int(ov_f)
                    balls_rem = int(round((ov_f - full_ov) * 10))
                    tot_balls = full_ov * 6 + balls_rem
                    econ = round(r_f / (tot_balls / 6.0), 2) if tot_balls > 0 else 0.0
                except Exception:
                    econ = 0.0
                bowling_list.append({
                    "id": bw.get("id", ""),
                    "headshot": bw.get("headshot", ""),
                    "name": bw["name"],
                    "overs": bw["overs"],
                    "maidens": bw["maidens"],
                    "runs": bw["runs"],
                    "wickets": bw["wickets"],
                    "economy": f"{econ:.2f}" if econ else "0.00"
                })

            tot_runs = str(inn_info.get("runs", 0))
            tot_wkts = str(inn_info.get("wickets", len(fow)))
            tot_balls = inn_info.get("balls", 0)
            full_ovs = tot_balls // 6
            rem_balls = tot_balls % 6
            ov_str = f"{full_ovs}.{rem_balls}" if rem_balls else f"{full_ovs}"
            total_formatted = f"{tot_runs}/{tot_wkts} ({ov_str} ov)" if ov_str != "0" else f"{tot_runs}/{tot_wkts}"

            # Check official competitor score & linescore for this team to ensure accurate totals
            if comp_for_inn:
                linescores = comp_for_inn.get("linescores", [])
                bat_ls = next((ls for ls in linescores if ls.get("period") == int(inn_num) and ls.get("isBatting") is not False), None)
                if bat_ls:
                    r_ls = bat_ls.get("runs")
                    w_ls = bat_ls.get("wickets")
                    ov_ls = bat_ls.get("overs")
                    if r_ls is not None:
                        tot_runs = str(r_ls)
                    if w_ls is not None:
                        tot_wkts = str(w_ls)
                    if ov_ls is not None:
                        ov_s = str(ov_ls)[:-2] if str(ov_ls).endswith('.0') else str(ov_ls)
                        ov_str = ov_s
                        total_formatted = f"{tot_runs}/{tot_wkts} ({ov_s} ov)"
                else:
                    c_sc = comp_for_inn.get("score", "")
                    if c_sc:
                        total_formatted = clean_event_competitor_score(c_sc)

            # Calculate extras from ball-by-ball commentary playType
            p_wides, p_noballs, p_byes, p_legbyes, p_pen = 0, 0, 0, 0, 0
            for it in p_items:
                pt_desc = str(it.get("playType", {}).get("description", "")).lower()
                val = int(it.get("scoreValue", 0))
                if pt_desc == "wide":
                    p_wides += val if val > 0 else 1
                elif pt_desc in ["no ball", "no-ball"]:
                    p_noballs += val if val > 0 else 1
                elif pt_desc == "bye":
                    p_byes += val if val > 0 else 1
                elif pt_desc in ["leg bye", "leg-bye"]:
                    p_legbyes += val if val > 0 else 1
                elif "penalty" in pt_desc:
                    p_pen += val if val > 0 else 5

            pbp_extras_tot = p_wides + p_noballs + p_byes + p_legbyes + p_pen

            # Official recorded extras from commentary is the ground truth
            final_extras_tot = pbp_extras_tot
            # Only consider difference if no extras were explicitly tagged in commentary and innings is all out
            if final_extras_tot == 0 and str(tot_wkts) == "10":
                bat_runs_sum = sum(int(b.get("runs", 0)) for b in batting_list if str(b.get("runs", "")).isdigit())
                tot_num = 0
                try:
                    tot_num = int(tot_runs)
                except Exception:
                    m_tot = re.search(r"(\d+)", str(tot_runs or ""))
                    if m_tot:
                        tot_num = int(m_tot.group(1))
                math_extras = max(0, tot_num - bat_runs_sum) if tot_num > 0 else 0
                if 0 < math_extras <= 35:
                    final_extras_tot = math_extras

            ext_breakdown = []
            if p_byes > 0: ext_breakdown.append(f"b {p_byes}")
            if p_legbyes > 0: ext_breakdown.append(f"lb {p_legbyes}")
            if p_wides > 0: ext_breakdown.append(f"w {p_wides}")
            if p_noballs > 0: ext_breakdown.append(f"nb {p_noballs}")
            if p_pen > 0: ext_breakdown.append(f"p {p_pen}")

            if ext_breakdown:
                extras_str = f"{final_extras_tot} ({', '.join(ext_breakdown)})"
            elif final_extras_tot > 0:
                extras_str = str(final_extras_tot)
            else:
                extras_str = "0"

            # Reconstruct partnerships for this innings
            pships_list = []
            batters_in_order = [b.get("name", "") for b in batting_list if b.get("name")]
            crease = batters_in_order[:2] if len(batters_in_order) >= 2 else []
            next_bat_idx = 2
            prev_runs = 0
            wkt_ordinal = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"]

            def match_player_tokens(n1, n2):
                if not n1 or not n2: return False
                t1 = set(re.sub(r'[^a-z0-9 ]', '', n1.lower()).split()) - {'c', 'wk', 'sub', 'captain'}
                t2 = set(re.sub(r'[^a-z0-9 ]', '', n2.lower()).split()) - {'c', 'wk', 'sub', 'captain'}
                return bool(t1 & t2)

            for idx, f in enumerate(fow):
                out_player = f.get("player", "")
                runs_at_fall = int(f.get("runs", 0))
                pship_runs_val = max(0, runs_at_fall - prev_runs)
                w_num = f.get("wicketNumber", idx + 1)
                w_label = wkt_ordinal[w_num - 1] if w_num <= len(wkt_ordinal) else f"{w_num}th"

                partner = ""
                if len(crease) == 2:
                    if match_player_tokens(out_player, crease[0]):
                        partner = crease[1]
                        if next_bat_idx < len(batters_in_order):
                            crease = [crease[1], batters_in_order[next_bat_idx]]
                            next_bat_idx += 1
                        else:
                            crease = [crease[1]]
                    elif match_player_tokens(out_player, crease[1]):
                        partner = crease[0]
                        if next_bat_idx < len(batters_in_order):
                            crease = [crease[0], batters_in_order[next_bat_idx]]
                            next_bat_idx += 1
                        else:
                            crease = [crease[0]]
                    else:
                        partner = crease[0]

                pships_list.append({
                    "wicket": w_label,
                    "wicketNumber": w_num,
                    "runs": str(pship_runs_val),
                    "scoreAtFall": str(runs_at_fall),
                    "overs": f.get("overs", ""),
                    "player1": out_player,
                    "player1Runs": "",
                    "player2": partner,
                    "player2Runs": "",
                    "isCurrent": False,
                    "summary": f"{pship_runs_val} runs for {w_label} wicket ({out_player} & {partner})" if partner else f"{pship_runs_val} runs for {w_label} wicket ({out_player})"
                })
                prev_runs = runs_at_fall

            not_outs = [b for b in batting_list if b.get("isNotOut")]
            if len(fow) < 10 and len(not_outs) >= 2 and total_formatted:
                tot_m = re.search(r"(\d+)", str(tot_runs))
                if tot_m:
                    curr_tot = int(tot_m.group(1))
                    current_pship_runs = max(0, curr_tot - prev_runs)
                    curr_wkt_num = len(fow) + 1
                    curr_wkt_label = wkt_ordinal[curr_wkt_num - 1] if curr_wkt_num <= len(wkt_ordinal) else f"{curr_wkt_num}th"

                    p1_name = not_outs[0].get("name", "")
                    p1_runs = not_outs[0].get("runs", "")
                    p2_name = not_outs[1].get("name", "")
                    p2_runs = not_outs[1].get("runs", "")

                    pships_list.append({
                        "wicket": f"{curr_wkt_label} (Current)",
                        "wicketNumber": curr_wkt_num,
                        "runs": str(current_pship_runs),
                        "scoreAtFall": f"{curr_tot}*",
                        "overs": "Current",
                        "player1": p1_name,
                        "player1Runs": p1_runs,
                        "player2": p2_name,
                        "player2Runs": p2_runs,
                        "isCurrent": True,
                        "summary": f"{current_pship_runs}* runs unbroken ({p1_name} & {p2_name})"
                    })

            if len(batting_list) > 0 or len(bowling_list) > 0 or len(fow) > 0 or (tot_runs and tot_runs != "0"):
                innings_data[inn_num] = {
                    "inningsNumber": inn_num,
                    "teamName": team_name,
                    "runs": tot_runs,
                    "wickets": str(tot_wkts) if tot_wkts is not None else str(len(fow)),
                    "overs": str(ov_str) if ov_str is not None else "",
                    "extras": extras_str,
                    "total": total_formatted,
                    "batting": batting_list,
                    "bowling": bowling_list,
                    "fow": fow,
                    "partnerships": pships_list
                }

        # Extract Live Crease
        latest_items = innings_dict[latest_inn_num]
        last_item = latest_items[-1]
        curr_b1 = last_item.get("batsman", {})
        curr_b2 = last_item.get("otherBatsman", {})
        curr_bw1 = last_item.get("bowler", {})
        curr_bw2 = last_item.get("otherBowler", {})

        live_batters = []
        if curr_b1 and curr_b1.get("athlete", {}).get("displayName"):
            b_name = curr_b1["athlete"]["displayName"]
            b_id = str(curr_b1["athlete"].get("id", ""))
            b_hshot = curr_b1["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{b_id}.png" if b_id else "")
            r = str(curr_b1.get("totalRuns", 0))
            b = str(curr_b1.get("faced", 0))
            f = str(curr_b1.get("fours", 0))
            s = str(curr_b1.get("sixes", 0))
            sr = round((float(r) / float(b)) * 100, 2) if float(b) > 0 else 0.0
            live_batters.append({
                "id": b_id,
                "headshot": b_hshot,
                "name": b_name,
                "isStriker": True,
                "runs": r,
                "balls": b,
                "fours": f,
                "sixes": s,
                "strikeRate": f"{sr:.2f}"
            })

        if curr_b2 and curr_b2.get("athlete", {}).get("displayName"):
            b_name = curr_b2["athlete"]["displayName"]
            b_id = str(curr_b2["athlete"].get("id", ""))
            b_hshot = curr_b2["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{b_id}.png" if b_id else "")
            r = str(curr_b2.get("totalRuns", 0))
            b = str(curr_b2.get("faced", 0))
            f = str(curr_b2.get("fours", 0))
            s = str(curr_b2.get("sixes", 0))
            sr = round((float(r) / float(b)) * 100, 2) if float(b) > 0 else 0.0
            live_batters.append({
                "id": b_id,
                "headshot": b_hshot,
                "name": b_name,
                "isStriker": False,
                "runs": r,
                "balls": b,
                "fours": f,
                "sixes": s,
                "strikeRate": f"{sr:.2f}"
            })

        active_bowler = None
        if curr_bw1 and curr_bw1.get("athlete", {}).get("displayName"):
            bw_name = curr_bw1["athlete"]["displayName"]
            bw_id = str(curr_bw1["athlete"].get("id", ""))
            bw_hshot = curr_bw1["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{bw_id}.png" if bw_id else "")
            ov = str(curr_bw1.get("overs", "0"))
            m = str(curr_bw1.get("maidens", "0"))
            r = str(curr_bw1.get("conceded", "0"))
            w = str(curr_bw1.get("wickets", "0"))
            try:
                ov_f = float(ov)
                full_ov = int(ov_f)
                balls_rem = int(round((ov_f - full_ov) * 10))
                tot_b = full_ov * 6 + balls_rem
                econ = round(float(r) / (tot_b / 6.0), 2) if tot_b > 0 else 0.0
            except Exception:
                econ = 0.0
            active_bowler = {
                "id": bw_id,
                "headshot": bw_hshot,
                "name": bw_name,
                "overs": ov,
                "maidens": m,
                "runs": r,
                "wickets": w,
                "economy": f"{econ:.2f}",
                "thisSpell": f"{ov}-{m}-{r}-{w}"
            }

        partner_bowler = None
        if curr_bw2 and curr_bw2.get("athlete", {}).get("displayName"):
            bw_name = curr_bw2["athlete"]["displayName"]
            bw_id = str(curr_bw2["athlete"].get("id", ""))
            bw_hshot = curr_bw2["athlete"].get("headshot", {}).get("href") or (f"https://a.espncdn.com/i/headshots/cricket/players/full/{bw_id}.png" if bw_id else "")
            ov = str(curr_bw2.get("overs", "0"))
            m = str(curr_bw2.get("maidens", "0"))
            r = str(curr_bw2.get("conceded", "0"))
            w = str(curr_bw2.get("wickets", "0"))
            try:
                ov_f = float(ov)
                full_ov = int(ov_f)
                balls_rem = int(round((ov_f - full_ov) * 10))
                tot_b = full_ov * 6 + balls_rem
                econ = round(float(r) / (tot_b / 6.0), 2) if tot_b > 0 else 0.0
            except Exception:
                econ = 0.0
            partner_bowler = {
                "id": bw_id,
                "headshot": bw_hshot,
                "name": bw_name,
                "overs": ov,
                "maidens": m,
                "runs": r,
                "wickets": w,
                "economy": f"{econ:.2f}",
                "thisSpell": f"{ov}-{m}-{r}-{w}"
            }

        recent_deliveries = []
        current_over_num = None
        for it in latest_items[-30:]:
            ov_info = it.get("over", {})
            ov_num = ov_info.get("number", 0)
            if current_over_num is not None and ov_num != current_over_num:
                recent_deliveries.append("|")
            current_over_num = ov_num
            
            d = it.get("dismissal", {})
            if d and d.get("dismissal"):
                recent_deliveries.append("W")
            else:
                pt = it.get("playType", {}).get("description", "").lower()
                sc_val = it.get("scoreValue", 0)
                if "wide" in pt:
                    recent_deliveries.append(f"{sc_val}w" if sc_val > 1 else "wd")
                elif "no ball" in pt or "noball" in pt:
                    recent_deliveries.append(f"{sc_val}nb" if sc_val > 1 else "nb")
                elif "bye" in pt:
                    recent_deliveries.append(f"{sc_val}b" if sc_val > 1 else "b")
                elif "leg bye" in pt:
                    recent_deliveries.append(f"{sc_val}lb" if sc_val > 1 else "lb")
                else:
                    recent_deliveries.append(str(sc_val))

        # Calculate True Live Crease Partnership from last FoW
        active_fow = innings_data.get(latest_inn_num, {}).get("fow", [])
        last_fow_runs = 0
        last_fow_balls = 0
        if active_fow:
            last_f = active_fow[-1]
            last_fow_runs = int(last_f.get("runs", 0))
            def ov_to_balls_hlp(ov_s):
                m = re.search(r'(\d+)(?:\.(\d+))?', str(ov_s))
                if not m: return 0
                return int(m.group(1)) * 6 + (int(m.group(2)) if m.group(2) else 0)
            last_fow_balls = ov_to_balls_hlp(last_f.get("overs", "0"))

        tot_m = re.search(r"(\d+)", str(innings_data.get(latest_inn_num, {}).get("runs", 0)))
        curr_inn_tot = int(tot_m.group(1)) if tot_m else 0
        tot_balls_curr = last_item.get("innings", {}).get("balls", 0)

        pship_runs = max(0, curr_inn_tot - last_fow_runs)
        pship_balls = max(0, tot_balls_curr - last_fow_balls)

        batters_names = [b.get("name") for b in live_batters if b.get("name")]
        if len(batters_names) >= 2:
            pship_str = f"{pship_runs} runs ({pship_balls}b)" if pship_balls > 0 else f"{pship_runs} runs"
        elif len(batters_names) == 1:
            pship_str = f"{pship_runs} runs ({pship_balls}b)" if pship_balls > 0 else f"{pship_runs} runs"
        else:
            pship_str = f"{pship_runs} runs"

        crr_val = str(last_item.get("innings", {}).get("runRate", "0.00"))
        inn_batting = innings_data[latest_inn_num].get("batting", [])
        last_bat_str = ""
        
        dismissed_batsmen = [b for b in inn_batting if b.get("dismissal") and str(b.get("dismissal")).lower().strip() not in ["not out", "batting", "yet to bat", "retired hurt"]]
        if dismissed_batsmen:
            last_out = dismissed_batsmen[-1]
            p_name = last_out.get("name") or last_out.get("player") or "Batter"
            dism = str(last_out.get("dismissal", "")).strip()
            r_num = str(last_out.get("runs", "0"))
            b_num = str(last_out.get("balls", ""))
            balls_part = f" ({b_num}b)" if b_num else ""
            ov_badge = ""
            if active_fow:
                last_f = active_fow[-1]
                if last_f.get("overs"):
                    ov_badge = f" ({last_f.get('overs')} ov)"
            
            if dism:
                last_bat_str = f"{p_name} {dism} • {r_num}{balls_part}{ov_badge}"
            else:
                last_bat_str = f"{p_name} • {r_num}{balls_part}{ov_badge}"
        elif active_fow:
            last_f = active_fow[-1]
            last_p_name = last_f.get("player", "").strip()
            last_ov = last_f.get("overs", "").strip()
            ov_badge = f" ({last_ov} ov)" if last_ov else ""
            p_match = next((b for b in inn_batting if last_p_name and (last_p_name.lower() in b.get("name", "").lower() or b.get("name", "").lower() in last_p_name.lower())), None)
            dism = str(p_match.get("dismissal", last_f.get("dismissal", ""))).strip() if p_match else str(last_f.get("dismissal", "")).strip()
            r_num = str(p_match.get("runs", last_f.get("runs", "0"))).strip() if p_match else str(last_f.get("runs", "0")).strip()
            b_num = str(p_match.get("balls", "")).strip() if p_match else ""
            balls_part = f" ({b_num}b)" if b_num else ""
            if dism and dism.lower() not in ["not out", "batting", "yet to bat"]:
                last_bat_str = f"{last_p_name} {dism} • {r_num}{balls_part}{ov_badge}"
            else:
                last_bat_str = f"{last_p_name} • {last_f.get('score', '')}{ov_badge}"

        live_crease = {
            "hasLiveCrease": True,
            "batters": live_batters,
            "activeBowler": active_bowler,
            "partnerBowler": partner_bowler,
            "partnership": pship_str,
            "lastWicket": last_bat_str,
            "fowList": active_fow,
            "recentDeliveries": recent_deliveries,
            "recentText": "",
            "crr": crr_val,
            "last10Overs": ""
        }

        # Build Commentary Stream
        commentary_list = []
        for it in reversed(items[-40:]):
            ov_info = it.get("over", {})
            ov_num = ov_info.get("number", 0)
            ov_ball = ov_info.get("ball", 0)
            ov_str = f"{ov_num}.{ov_ball}"
            
            short_txt = it.get("shortText", "")
            long_txt = it.get("text", "")
            full_text = f"{short_txt} - {long_txt}" if short_txt and long_txt else (short_txt or long_txt)
            
            d = it.get("dismissal", {})
            cat = "general"
            if d and d.get("dismissal"):
                cat = "milestone"
            elif any(k in full_text.lower() for k in ["six", "four", "boundary", "50 runs", "100 runs"]):
                cat = "milestone"
                
            commentary_list.append({
                "over": ov_str,
                "text": full_text,
                "category": cat,
                "time": ""
            })

        return innings_data, live_crease, commentary_list

    def _extract_live_crease(self, league_id: str, event_id: str, header: Dict[str, Any], innings_data: Dict[str, Any]) -> Dict[str, Any]:
        """Extract current batters, current bowler figure, partnership, and ball-by-ball stream."""
        game_url = None
        for l in header.get("links", []):
            href = l.get("href", "")
            if f"/game/{event_id}" in href:
                game_url = href
                break

        if not game_url:
            game_url = f"https://www.espn.in/cricket/series/{league_id}/game/{event_id}/"

        try:
            r = self.session.get(game_url, timeout=6)
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, "html.parser")
                t0 = soup.find("table")
                if t0:
                    rows = t0.find_all("tr")
                    batters = []
                    bowlers = []
                    pship = ""
                    last_bat = ""
                    fow = ""
                    recent_raw = ""
                    crr = ""
                    last_10 = ""
                    current_sec = None

                    for row in rows:
                        cells = [c.get_text(strip=True) for c in row.find_all(["th", "td"])]
                        if not cells:
                            continue
                        row_txt = " ".join(cells)

                        if "CRR:" in row_txt:
                            crr_m = re.search(r"CRR:([\d\.]+)", row_txt)
                            if crr_m: crr = crr_m.group(1)
                            l10_m = re.search(r"Last 10 Overs:([^\s]+)", row_txt)
                            if l10_m: last_10 = l10_m.group(1)

                        if "BATSMEN" in cells[0]:
                            current_sec = "bat"
                            continue
                        elif "BOWLERS" in cells[0]:
                            current_sec = "bwl"
                            continue
                        elif "Current Partnership" in row_txt or "P'SHIP" in row_txt or "Reviews" in row_txt or "Recent" in row_txt:
                            current_sec = None

                        if current_sec == "bat" and len(cells) >= 6:
                            name_raw = cells[0]
                            is_striker = "*" in name_raw
                            clean_n = clean_player_name(name_raw)
                            batters.append({
                                "name": clean_n,
                                "isStriker": is_striker,
                                "runs": cells[1],
                                "balls": cells[2],
                                "fours": cells[3],
                                "sixes": cells[4],
                                "strikeRate": cells[5]
                            })

                        elif current_sec == "bwl" and len(cells) >= 6:
                            clean_n = clean_player_name(cells[0])
                            ov_val = cells[1]
                            m_val = cells[2]
                            r_val = cells[3]
                            w_val = cells[4]
                            raw_econ = cells[5]
                            calc_econ = compute_economy_rate(ov_val, r_val)
                            econ_final = calc_econ if (calc_econ != "0.00" or raw_econ == "0.00") else raw_econ
                            spell_str = cells[9] if len(cells) >= 10 and cells[9] else f"{ov_val}-{m_val}-{r_val}-{w_val}"
                            bowlers.append({
                                "name": clean_n,
                                "overs": ov_val,
                                "maidens": m_val,
                                "runs": r_val,
                                "wickets": w_val,
                                "economy": econ_final,
                                "thisSpell": spell_str
                            })

                        if "Current Partnership" in row_txt or "P'SHIP" in row_txt:
                            p_m = re.search(r"(\d+\s+runs?(?:\s*\([^\)]*\))?)", row_txt, re.I)
                            if p_m: pship = p_m.group(1).strip()
                            fow_m = re.search(r"FoW\s*:\s*([^\n]+)", row_txt)
                            if fow_m: fow = fow_m.group(1).replace("FoW :", "").strip()
                            lbat_m = re.search(r"L'BAT\s*:\s*([^F]+)", row_txt)
                            if lbat_m: last_bat = lbat_m.group(1).strip()

                        if "Recent" in row_txt:
                            recent_raw = row_txt.replace("Recent", "").strip()

                    recent_deliveries = []
                    if recent_raw:
                        over_chunks = recent_raw.split("|")
                        for o_idx, chunk in enumerate(over_chunks):
                            if o_idx > 0:
                                recent_deliveries.append("|")
                            tokens = re.findall(r'(\d+[a-z]+|[a-z]+\d+|\d+|\.|\w)', chunk)
                            for t in tokens:
                                recent_deliveries.append("0" if (t == "." or t == "•") else t)
                    # Ensure at most 1 batter is marked on strike from source
                    striker_count = sum(1 for b in batters if b.get("isStriker"))
                    if striker_count > 1:
                        for idx, b in enumerate(batters):
                            b["isStriker"] = (idx == 0)

                    # Sort bowlers so currently bowling bowler (with fractional over e.g. 5.3 ov) is at index 0 on top
                    if len(bowlers) > 1:
                        frac_bwl_idx = next((i for i, b in enumerate(bowlers) if re.search(r'\.[1-5]$', str(b.get('overs', '')))), -1)
                        if frac_bwl_idx > 0:
                            bowlers.insert(0, bowlers.pop(frac_bwl_idx))

                    if batters or bowlers:
                        active_fow = []
                        latest_inn_key = str(max([int(k) for k in innings_data.keys() if k.isdigit()])) if innings_data else None
                        if latest_inn_key:
                            active_fow = innings_data[latest_inn_key].get("fow", [])
                            if active_fow:
                                last_f = active_fow[-1]
                                last_p_name = last_f.get("player", "").strip()
                                last_ov = last_f.get("overs", "").strip()
                                ov_badge = f" ({last_ov} ov)" if last_ov else ""

                                inn_batting = innings_data[latest_inn_key].get("batting", [])
                                p_match = next((b for b in inn_batting if last_p_name and (last_p_name.lower() in b.get("name", "").lower() or b.get("name", "").lower() in last_p_name.lower())), None)
                                if p_match:
                                    dism = str(p_match.get("dismissal", "")).strip()
                                    r_num = str(p_match.get("runs", last_f.get("runs", "0"))).strip()
                                    b_num = str(p_match.get("balls", "")).strip()
                                    balls_part = f" ({b_num}b)" if b_num else ""
                                    if dism and dism.lower() not in ["not out", "batting"]:
                                        last_bat = f"{p_match.get('name', last_p_name)} {dism} {r_num}{balls_part}{ov_badge}"
                                    else:
                                        last_bat = f"{p_match.get('name', last_p_name)} {r_num}{balls_part}{ov_badge}"
                                else:
                                    last_bat = f"{last_p_name} • {last_f.get('score', '')}{ov_badge}"

                        if not last_bat and innings_data and latest_inn_key and latest_inn_key in innings_data:
                            inn_batting = innings_data[latest_inn_key].get("batting", [])
                            dismissed = [b for b in inn_batting if b.get("dismissal") and b.get("dismissal").lower() not in ["not out", "batting", "yet to bat"]]
                            if dismissed:
                                last_out = dismissed[-1]
                                d = last_out.get("dismissal", "").strip()
                                r = str(last_out.get("runs", "0"))
                                b_cnt = str(last_out.get("balls", ""))
                                b_part = f" ({b_cnt}b)" if b_cnt else ""
                                last_bat = f"{last_out.get('name', 'Batter')} {d} {r}{b_part}"

                        if pship:
                            p_balls = compute_partnership_balls(innings_data, latest_inn_key)
                            if p_balls > 0 and 'b' not in pship.lower():
                                pship = re.sub(r'(\d+\s*runs?)', rf'\1 ({p_balls}b)', pship, count=1)

                        return {
                            "hasLiveCrease": True,
                            "batters": batters,
                            "activeBowler": bowlers[0] if bowlers else None,
                            "partnerBowler": bowlers[1] if len(bowlers) > 1 else None,
                            "partnership": pship,
                            "lastWicket": last_bat or fow or "",
                            "fowList": active_fow,
                            "recentDeliveries": recent_deliveries,
                            "recentText": recent_raw,
                            "crr": crr,
                            "last10Overs": last_10
                        }
        except Exception:
            pass

        # Fallback: compute from the latest active innings
        latest_inn_key = str(max([int(k) for k in innings_data.keys()])) if innings_data else None
        if latest_inn_key:
            inn = innings_data[latest_inn_key]
            not_out_batters = []
            outs = []
            for b in inn.get("batting", []):
                r_val = str(b.get("runs", "")).strip()
                b_val = str(b.get("balls", "")).strip()
                d_val = str(b.get("dismissal", "")).lower().strip()
                
                # Check if out or retired hurt
                is_retired = any(k in d_val for k in ["retired hurt", "retd hurt", "retired ill", "retired out", "retired", "absent hurt", "absent ill", "retd"])
                is_out = is_retired or any(d_val.startswith(k) or f" {k} " in f" {d_val} " for k in ["c ", "b ", "lbw", "run out", "st ", "hit wicket", "handled the ball", "obstructing"])
                if is_out:
                    outs.append(b)
                elif not is_retired and ("not out" in d_val or "batting" in d_val or "*" in d_val or (d_val == "" and (r_val != "" or b_val != ""))):
                    sr_val = compute_strike_rate(r_val, b_val)
                    not_out_batters.append({
                        "name": b.get("name"),
                        "isStriker": ("*" in d_val or "*" in str(b.get("name", ""))),
                        "runs": b.get("runs", "0"),
                        "balls": b.get("balls", "0"),
                        "fours": b.get("fours", "0"),
                        "sixes": b.get("sixes", "0"),
                        "strikeRate": sr_val if sr_val > 0 else b.get("strikeRate", 0.0)
                    })

            striker_count = sum(1 for b in not_out_batters if b.get("isStriker"))
            if striker_count != 1 and len(not_out_batters) > 0:
                for idx, b in enumerate(not_out_batters):
                    b["isStriker"] = (idx == 0)

            # Detect bowler currently bowling (fractional overs e.g. 5.3 ov) and put on top
            bowling_list = inn.get("bowling", [])
            active_bwl = None
            partner_bwl = None

            for b in bowling_list:
                ov_str = str(b.get("overs", "0")).strip()
                if re.search(r'\.[1-5]$', ov_str):
                    active_bwl = dict(b)
                    break

            if not active_bwl and bowling_list:
                active_bwl = dict(bowling_list[-1])

            if active_bwl:
                other_bwls = [b for b in bowling_list if b.get("name") != active_bwl.get("name")]
                if other_bwls:
                    partner_bwl = dict(other_bwls[-1])

            if active_bwl:
                active_bwl["economy"] = compute_economy_rate(active_bwl.get("overs"), active_bwl.get("runs"))
                active_bwl["thisSpell"] = f"{active_bwl.get('overs', '0')}-{active_bwl.get('maidens', '0')}-{active_bwl.get('runs', '0')}-{active_bwl.get('wickets', '0')}"

            if partner_bwl:
                partner_bwl["economy"] = compute_economy_rate(partner_bwl.get("overs"), partner_bwl.get("runs"))
                partner_bwl["thisSpell"] = f"{partner_bwl.get('overs', '0')}-{partner_bwl.get('maidens', '0')}-{partner_bwl.get('runs', '0')}-{partner_bwl.get('wickets', '0')}"

            # Compute batter partnership (runs and balls/overs only, no batter names)
            pship_str = ""
            p_balls = compute_partnership_balls(innings_data, latest_inn_key)
            balls_tag = f" ({p_balls}b)" if p_balls > 0 else ""

            if inn.get("partnerships"):
                last_p = inn["partnerships"][-1]
                p_runs = last_p.get("runs", "")
                ovs = last_p.get("overs", "")
                if ovs and ovs != "Current":
                    pship_str = f"{p_runs} runs{balls_tag} ({ovs} ov)"
                elif p_runs:
                    pship_str = f"{p_runs} runs{balls_tag}"

            if not pship_str and len(not_out_batters) >= 2:
                b1, b2 = not_out_batters[0], not_out_batters[1]
                try:
                    tot_r = int(re.search(r'\d+', str(b1.get('runs', 0))).group(0)) + int(re.search(r'\d+', str(b2.get('runs', 0))).group(0))
                except Exception:
                    tot_r = 0
                pship_str = f"{tot_r} runs{balls_tag}" if (tot_r > 0 or balls_tag) else "Unbroken"
            elif not pship_str and len(not_out_batters) == 1:
                b1 = not_out_batters[0]
                pship_str = f"{b1.get('runs', '0')} runs{balls_tag}"

            # Compute last dismissed wicket (strictly from chronological FOW latest wicket)
            last_wkt_str = ""
            active_fow_list = inn.get("fow", [])
            if active_fow_list:
                last_f = active_fow_list[-1]
                last_p_name = last_f.get("player", "").strip()
                last_ov = last_f.get("overs", "").strip()
                ov_badge = f" ({last_ov} ov)" if last_ov else ""

                inn_batting = inn.get("batting", [])
                p_match = next((b for b in inn_batting if last_p_name and (last_p_name.lower() in b.get("name", "").lower() or b.get("name", "").lower() in last_p_name.lower())), None)
                if p_match:
                    dism = str(p_match.get("dismissal", "")).strip()
                    r_num = str(p_match.get("runs", last_f.get("runs", "0"))).strip()
                    b_num = str(p_match.get("balls", "")).strip()
                    balls_part = f" ({b_num}b)" if b_num else ""
                    if dism and dism.lower() not in ["not out", "batting"]:
                        last_wkt_str = f"{p_match.get('name', last_p_name)} {dism} {r_num}{balls_part}{ov_badge}"
                    else:
                        last_wkt_str = f"{p_match.get('name', last_p_name)} {r_num}{balls_part}{ov_badge}"
                else:
                    last_wkt_str = f"{last_p_name} {last_f.get('score', '')}{ov_badge}"
            elif outs:
                last_out = outs[-1]
                dism = last_out.get("dismissal", "").strip()
                r_num = last_out.get("runs", "0")
                b_num = last_out.get("balls", "")
                balls_part = f" ({b_num}b)" if b_num else ""
                last_wkt_str = f"{last_out['name']} {dism} {r_num}{balls_part}"

            fallback_crr = compute_crr_from_score(inn.get("total", ""))

            return {
                "hasLiveCrease": (len(not_out_batters) > 0 or active_bwl is not None),
                "batters": not_out_batters[:2],
                "activeBowler": active_bwl,
                "partnerBowler": partner_bwl,
                "partnership": pship_str,
                "lastWicket": last_wkt_str,
                "fowList": inn.get("fow", []),
                "recentDeliveries": [],
                "recentText": "",
                "crr": fallback_crr,
                "last10Overs": ""
            }

        return {"hasLiveCrease": False, "batters": [], "activeBowler": None, "recentDeliveries": []}

    def _is_scorecard_more_complete(self, source_a: Dict[str, Any], source_b: Dict[str, Any]) -> bool:
        """Check if source_a has richer scorecard data (more detailed dismissals with catchers/bowlers or more batsmen)."""
        count_a = sum(len(inn.get("batting", [])) for inn in source_a.values())
        count_b = sum(len(inn.get("batting", [])) for inn in source_b.values())
        
        # Check dismissal detail quality (e.g. contains ' b ' indicating bowler/catcher)
        detailed_dismissals_a = sum(
            sum(1 for b in inn.get("batting", []) if " b " in b.get("dismissal", "").lower() or "c & b" in b.get("dismissal", "").lower())
            for inn in source_a.values()
        )
        detailed_dismissals_b = sum(
            sum(1 for b in inn.get("batting", []) if " b " in b.get("dismissal", "").lower() or "c & b" in b.get("dismissal", "").lower())
            for inn in source_b.values()
        )
        
        if detailed_dismissals_a > detailed_dismissals_b:
            return True
        return count_a >= count_b

    def _fetch_cricbuzz_scorecard(self, team1: str, team2: str, expected_players: Optional[Set[str]] = None, team1_abbr: str = "", team2_abbr: str = "") -> Optional[Dict[str, Any]]:
        """Fetch and parse full multi-innings scorecard with exact dismissals (catcher + bowler) from Cricbuzz."""
        try:
            live_url = "https://www.cricbuzz.com/cricket-match/live-scores"
            r_live = self.session.get(live_url, timeout=5)
            if r_live.status_code != 200:
                return None

            soup_live = BeautifulSoup(r_live.text, "html.parser")
            a1 = get_team_aliases(team1, team1_abbr)
            a2 = get_team_aliases(team2, team2_abbr)

            target_href = None
            for a in soup_live.find_all("a", href=re.compile(r"/live-cricket-scores/\d+/")):
                href = a["href"]
                if match_teams_in_cricbuzz_href(href, a1, a2, team1, team2):
                    target_href = href
                    break

            if not target_href:
                return None

            sc_url = target_href.replace("/live-cricket-scores/", "/live-cricket-scorecard/")
            if not sc_url.startswith("http"):
                sc_url = "https://www.cricbuzz.com" + sc_url

            r_sc = self.session.get(sc_url, timeout=5)
            if r_sc.status_code != 200:
                return None

            soup_sc = BeautifulSoup(r_sc.text, "html.parser")
            parsed_data = self._parse_cricbuzz_html(soup_sc)
            if not parsed_data:
                return None

            # Roster validation safeguard: ensure parsed players belong to this fixture
            if expected_players and len(expected_players) >= 4:
                parsed_names = set()
                for inn in parsed_data.values():
                    for b in inn.get("batting", []):
                        parsed_names.add(b.get("name", "").lower())
                    for bw in inn.get("bowling", []):
                        parsed_names.add(bw.get("name", "").lower())

                parsed_tokens = set()
                for n in parsed_names:
                    parsed_tokens.update(re.findall(r'[a-z]{3,}', n))

                exp_tokens = set()
                for n in expected_players:
                    exp_tokens.update(re.findall(r'[a-z]{3,}', n))

                # If there's 0 player overlap, this scorecard belongs to an entirely different match (e.g. senior test vs u19)
                if not (parsed_tokens & exp_tokens):
                    return None

            return parsed_data
        except Exception:
            return None

    def _fetch_espn_web_scorecard(self, league_id: str, event_id: str) -> tuple[Dict[str, Any], Dict[str, Any]]:
        """Fetch and parse live HTML scorecard from ESPN India mobile/desktop site as reliable fallback for U19/youth/domestic fixtures."""
        try:
            url = f"https://www.espn.in/cricket/series/{league_id}/game/{event_id}/full-scorecard"
            r = self.session.get(url, timeout=6)
            if r.status_code != 200:
                return {}, {}

            soup = BeautifulSoup(r.text, "html.parser")
            tables = soup.find_all("table")
            if not tables:
                return {}, {}

            innings_data = {}
            live_crease = {}
            inn_index = 1

            for t in tables:
                rows = t.find_all("tr")
                if not rows:
                    continue
                first_row = [td.get_text(strip=True) for td in rows[0].find_all(["th", "td"])]
                title_str = " ".join(first_row).lower()

                full_table_text = t.get_text(separator=" ", strip=True)
                if "batsmen" in full_table_text.lower() and "bowlers" in full_table_text.lower():
                    batters = []
                    bowlers = []
                    section = "batsmen"
                    partner_text = ""
                    last_bat_text = ""
                    fow_text = ""
                    recent_text = ""

                    for tr in rows:
                        cells = [td.get_text(strip=True) for td in tr.find_all(["th", "td"])]
                        if not cells:
                            continue
                        c0 = cells[0].lower()
                        row_str = " ".join(cells)

                        if "bowlers" in c0:
                            section = "bowlers"
                            continue
                        elif "partnership" in row_str.lower():
                            p_m = re.search(r"P'SHIP\s*:\s*([^L]+)", row_str, re.I)
                            if p_m: partner_text = p_m.group(1).strip()
                            l_m = re.search(r"L'BAT\s*:\s*([^F]+)", row_str, re.I)
                            if l_m: last_bat_text = l_m.group(1).strip()
                            f_m = re.search(r"FoW\s*:\s*(.+)", row_str, re.I)
                            if f_m: fow_text = f_m.group(1).strip()
                            continue
                        elif "recent" in c0:
                            recent_text = cells[0].replace("Recent", "").strip() if len(cells) == 1 else cells[1]
                            continue

                        if section == "batsmen" and len(cells) >= 6 and cells[0] not in ["BATSMEN", ""]:
                            raw_name = cells[0]
                            clean_name = raw_name.split("*")[0].split("(")[0].strip()
                            half_len = len(clean_name) // 2
                            if half_len > 3 and clean_name[:half_len] == clean_name[half_len:]:
                                clean_name = clean_name[:half_len]
                            batters.append({
                                "name": clean_name,
                                "runs": cells[1],
                                "balls": cells[2],
                                "fours": cells[3],
                                "sixes": cells[4],
                                "strikeRate": cells[5],
                                "onStrike": "*" in raw_name
                            })
                        elif section == "bowlers" and len(cells) >= 6 and cells[0] not in ["BOWLERS", ""]:
                            raw_name = cells[0]
                            clean_name = raw_name.split("(")[0].strip()
                            half_len = len(clean_name) // 2
                            if half_len > 3 and clean_name[:half_len] == clean_name[half_len:]:
                                clean_name = clean_name[:half_len]
                            bowlers.append({
                                "name": clean_name,
                                "overs": cells[1],
                                "maidens": cells[2],
                                "runs": cells[3],
                                "wickets": cells[4],
                                "economy": cells[5]
                            })

                    if batters or bowlers:
                        live_crease = {
                            "hasLiveCrease": True,
                            "batters": batters,
                            "bowlers": bowlers,
                            "partnership": partner_text,
                            "lastBatterOut": last_bat_text,
                            "fow": fow_text,
                            "recentDeliveries": recent_text
                        }

                elif "innings" in title_str:
                    team_match = re.search(r'([a-z0-9\s\-]+?)\s*innings', title_str, re.I)
                    raw_team_name = team_match.group(1).strip().title() if team_match else f"Innings {inn_index}"
                    inn_key = str(inn_index)
                    inn_index += 1

                    batting = []
                    extras = ""
                    total = ""

                    for tr in rows[1:]:
                        cells = [td.get_text(strip=True) for td in tr.find_all(["th", "td"])]
                        if not cells:
                            continue
                        c0 = cells[0].lower()
                        if "extras" in c0:
                            extras = cells[1] if len(cells) > 1 else ""
                        elif "total" in c0:
                            total = cells[1] if len(cells) > 1 else ""
                        elif len(cells) >= 3 and cells[0] and not any(k in c0 for k in ["did not bat", "yet to bat", "fall of wickets"]):
                            name = cells[0]
                            clean_name = re.sub(r'[\*\†]', '', name).strip()
                            dismissal = cells[1] if len(cells) > 1 else ""
                            runs = cells[2] if len(cells) > 2 else "0"
                            balls = cells[3] if len(cells) > 3 else "0"
                            fours = cells[4] if len(cells) > 4 else "0"
                            sixes = cells[5] if len(cells) > 5 else "0"
                            sr = cells[6] if len(cells) > 6 else "-"
                            if runs != "":
                                batting.append({
                                    "name": clean_name,
                                    "dismissal": dismissal,
                                    "runs": runs,
                                    "balls": balls,
                                    "fours": fours,
                                    "sixes": sixes,
                                    "strikeRate": sr,
                                    "active": "not out" in dismissal.lower()
                                })

                    innings_data[inn_key] = {
                        "team": raw_team_name,
                        "batting": batting,
                        "bowling": [],
                        "extras": extras,
                        "total": total,
                        "fow": []
                    }

                elif "bowling" in title_str and innings_data:
                    latest_key = list(innings_data.keys())[-1]
                    bowling = []
                    for tr in rows[1:]:
                        cells = [td.get_text(strip=True) for td in tr.find_all(["th", "td"])]
                        if len(cells) >= 5 and cells[0]:
                            name = cells[0]
                            overs = cells[1] if len(cells) > 1 else "0"
                            maidens = cells[2] if len(cells) > 2 else "0"
                            runs = cells[3] if len(cells) > 3 else "0"
                            wickets = cells[4] if len(cells) > 4 else "0"
                            econ = cells[5] if len(cells) > 5 else "0.0"
                            bowling.append({
                                "name": name,
                                "overs": overs,
                                "maidens": maidens,
                                "runs": runs,
                                "wickets": wickets,
                                "economy": econ
                            })
                    innings_data[latest_key]["bowling"] = bowling

            return innings_data, live_crease
        except Exception:
            return {}, {}

    def _parse_cricbuzz_html(self, soup: BeautifulSoup) -> Dict[str, Any]:
        """Parse clean HTML tables and grids from Cricbuzz scorecard."""
        innings_data = {}
        banners = soup.find_all("div", class_=lambda c: c and "bg-cbGrnCyn" in str(c) and "justify-between" in str(c))

        inn_count = 1
        for banner in banners:
            title_text = banner.get_text(separator=" ", strip=True)
            inn_container = banner.parent
            if not inn_container:
                continue

            batting_rows = inn_container.find_all("div", class_=re.compile(r"scorecard-bat-grid"))
            if not batting_rows:
                # If no modern grid, check if classic scorecard tables are present
                classic_table = inn_container.find("table")
                if not classic_table and ("innings" not in title_text.lower() and not re.search(r'\d+[\-/]\d+', title_text)):
                    continue

            team_name = title_text
            if " Inning" in team_name:
                parts = team_name.split("Inning")
                team_name = parts[0].strip() + " Innings"
            elif re.search(r'\d+[\-/]\d+', team_name):
                m_tm = re.search(r'^(?:[A-Z]{2,4}\s+)?([A-Za-z\s]+?)\s+\d+[\-/]', team_name)
                if m_tm:
                    team_name = m_tm.group(1).strip()

            batting = []
            bowling = []

            # 1. Modern Cricbuzz Tailwind Grid
            if batting_rows:
                for row in batting_rows:
                    cols = row.find_all(recursive=False)
                    if len(cols) < 6:
                        continue

                    first_col = cols[0]
                    for tag in first_col.find_all(lambda t: t.get("role") == "menu" or (t.name in ["ul", "div", "li"] and any(k in str(t.get("class", [])) for k in ["z-1", "invisible", "list-none", "opacity-0"]))):
                        tag.decompose()
                    for ul in first_col.find_all("ul"):
                        ul.decompose()

                    sub_divs = [d.get_text(strip=True) for d in first_col.find_all(recursive=False) if d.get_text(strip=True)]
                    if not sub_divs:
                        name = first_col.get_text(strip=True)
                        dismissal = ""
                    elif len(sub_divs) == 1:
                        name = sub_divs[0]
                        dismissal = "not out"
                    else:
                        name = sub_divs[0]
                        dismissal = sub_divs[1]

                    name = re.sub(r'View\s+match\s+performance|View\s+profile', '', name, flags=re.I).strip()
                    dismissal = re.sub(r'View\s+match\s+performance|View\s+profile', '', dismissal, flags=re.I).strip()

                    if name in ["Batter", "BATSMEN", ""]:
                        continue

                    runs_str = cols[1].get_text(strip=True)
                    balls_str = cols[2].get_text(strip=True)
                    fours_str = cols[3].get_text(strip=True)
                    sixes_str = cols[4].get_text(strip=True)
                    sr_str = cols[5].get_text(strip=True)

                    try:
                        sr = float(sr_str)
                    except Exception:
                        sr = 0.0

                    is_not_out = ("not out" in dismissal.lower() or "batting" in dismissal.lower())

                    batting.append({
                        "name": name,
                        "dismissal": dismissal,
                        "isNotOut": is_not_out,
                        "runs": runs_str,
                        "balls": balls_str,
                        "fours": fours_str,
                        "sixes": sixes_str,
                        "strikeRate": sr
                    })

                bowling_rows = inn_container.find_all("div", class_=re.compile(r"scorecard-bowl-grid|scorecard-bwl-grid"))
                for row in bowling_rows:
                    cols = row.find_all(recursive=False)
                    if len(cols) < 6:
                        continue

                    first_col = cols[0]
                    for tag in first_col.find_all(lambda t: t.get("role") == "menu" or (t.name in ["ul", "div", "li"] and any(k in str(t.get("class", [])) for k in ["z-1", "invisible", "list-none", "opacity-0"]))):
                        tag.decompose()
                    for ul in first_col.find_all("ul"):
                        ul.decompose()

                    name = first_col.get_text(strip=True)
                    name = re.sub(r'View\s+match\s+performance|View\s+profile', '', name, flags=re.I).strip()
                    if name in ["Bowler", "BOWLERS", ""]:
                        continue

                    overs = cols[1].get_text(strip=True)
                    maidens = cols[2].get_text(strip=True)
                    conceded = cols[3].get_text(strip=True)
                    wkts = cols[4].get_text(strip=True)
                    raw_econ = cols[7].get_text(strip=True) if len(cols) >= 8 else (cols[5].get_text(strip=True) if len(cols) >= 6 else "0.00")
                    calc_econ = compute_economy_rate(overs, conceded)
                    econ = calc_econ if (calc_econ != "0.00" or raw_econ == "0.00") else raw_econ

                    bowling.append({
                        "name": name,
                        "overs": overs,
                        "maidens": maidens,
                        "runs": conceded,
                        "wickets": wkts,
                        "economy": econ
                    })

            # Extras & Total
            extras_txt = ""
            total_txt = ""
            txt_lines = [d.get_text(strip=True) for d in inn_container.find_all(["div", "span"]) if d.get_text(strip=True)]
            for t in txt_lines:
                if t.startswith("Extras") and "(" in t:
                    extras_txt = t.replace("Extras", "").strip()
                elif t.startswith("Total") and ("(" in t or "-" in t or "/" in t):
                    raw_tot = t.replace("Total", "").strip()
                    clean_tot = re.sub(r',\s*RR:\s*[\d\.]+', '', raw_tot, flags=re.I).strip()
                    clean_tot = re.sub(r'(\d+[\-/]\d+|\d+)\(', r'\1 (', clean_tot)
                    total_txt = clean_tot

            # Parse Partnerships & FoW
            fow_list = []
            partnerships = []
            fow_divs = inn_container.find_all(lambda tag: tag.name == "div" and "Fall of Wickets" in tag.get_text() and len(tag.get_text()) < 800)
            for fd in fow_divs:
                for tag in fd.find_all(["ul", "div", "li"], class_=lambda c: c and any(k in str(c) for k in ["z-1", "invisible", "list-none"])):
                    tag.decompose()
                txt = fd.get_text(separator=" ", strip=True)
                if "-" in txt or "/" in txt:
                    f_list, p_list = self._parse_fow_and_partnerships(txt, total_txt, batting)
                    if len(f_list) > len(fow_list):
                        fow_list = f_list
                        partnerships = p_list

            innings_data[str(inn_count)] = {
                "inningsNumber": str(inn_count),
                "teamName": team_name,
                "runs": total_txt.split("-")[0] if "-" in total_txt else (total_txt.split("/")[0] if "/" in total_txt else ""),
                "extras": extras_txt,
                "total": total_txt,
                "batting": batting,
                "bowling": bowling,
                "fow": fow_list,
                "partnerships": partnerships
            }
            inn_count += 1

        return innings_data

    def _parse_fow_and_partnerships(self, fow_raw_text: str, inn_total: str = "", batting_list: List[Dict[str, Any]] = None) -> tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Compute structured Fall of Wickets list and accurate partnership stand runs with both batters."""
        fow_list = []
        partnerships = []
        if batting_list is None:
            batting_list = []

        matches = re.findall(r"([A-Za-z\s\.\'\-]+?)\s+(?:View[^\d]+)?(\d+[\-/]\d+)\s+(\d+\.?\d*)", fow_raw_text)
        wkt_ordinal = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"]

        seen_wkts = set()
        for p_name, score_wkt, ov in matches:
            clean_name = p_name.replace("Fall of Wickets", "").replace("Score Over", "").replace("View match performance", "").replace("View profile", "").strip()
            parts = score_wkt.split("-") if "-" in score_wkt else score_wkt.split("/")
            try:
                runs_at_fall = int(parts[0])
                wkt_num = int(parts[1])
            except Exception:
                continue

            if wkt_num in seen_wkts:
                continue
            seen_wkts.add(wkt_num)

            wkt_label = wkt_ordinal[wkt_num - 1] if wkt_num <= len(wkt_ordinal) else f"{wkt_num}th"

            fow_list.append({
                "wicketNumber": wkt_num,
                "wicket": wkt_label,
                "score": score_wkt,
                "runs": runs_at_fall,
                "overs": ov,
                "player": clean_name
            })

        # Reconstruct full partnerships with both batters
        batters_in_order = [b.get("name", "") for b in batting_list if b.get("name")]
        crease = batters_in_order[:2] if len(batters_in_order) >= 2 else []
        next_bat_idx = 2
        prev_runs = 0

        def match_player_tokens(n1, n2):
            if not n1 or not n2: return False
            t1 = set(re.sub(r'[^a-z0-9 ]', '', n1.lower()).split()) - {'c', 'wk', 'sub', 'captain'}
            t2 = set(re.sub(r'[^a-z0-9 ]', '', n2.lower()).split()) - {'c', 'wk', 'sub', 'captain'}
            return bool(t1 & t2)

        for idx, f in enumerate(fow_list):
            out_player = f.get("player", "")
            runs_at_fall = f.get("runs", 0)
            pship_runs = max(0, runs_at_fall - prev_runs)
            w_num = f.get("wicketNumber", idx + 1)
            w_label = wkt_ordinal[w_num - 1] if w_num <= len(wkt_ordinal) else f"{w_num}th"

            partner = ""
            if len(crease) == 2:
                if match_player_tokens(out_player, crease[0]):
                    partner = crease[1]
                    if next_bat_idx < len(batters_in_order):
                        crease = [crease[1], batters_in_order[next_bat_idx]]
                        next_bat_idx += 1
                    else:
                        crease = [crease[1]]
                elif match_player_tokens(out_player, crease[1]):
                    partner = crease[0]
                    if next_bat_idx < len(batters_in_order):
                        crease = [crease[0], batters_in_order[next_bat_idx]]
                        next_bat_idx += 1
                    else:
                        crease = [crease[0]]
                else:
                    partner = crease[0]

            partnerships.append({
                "wicket": w_label,
                "wicketNumber": w_num,
                "runs": str(pship_runs),
                "scoreAtFall": str(runs_at_fall),
                "overs": f.get("overs", ""),
                "player1": out_player,
                "player1Runs": "",
                "player2": partner,
                "player2Runs": "",
                "isCurrent": False,
                "summary": f"{pship_runs} runs for {w_label} wicket ({out_player} & {partner})" if partner else f"{pship_runs} runs for {w_label} wicket ({out_player})"
            })
            prev_runs = runs_at_fall

        # Unbroken partnership if active (only if less than 10 wickets fallen)
        not_outs = [b for b in batting_list if b.get("isNotOut")]
        if len(fow_list) < 10 and len(not_outs) >= 2 and inn_total:
            tot_m = re.search(r"(\d+)", str(inn_total))
            if tot_m:
                curr_tot = int(tot_m.group(1))
                current_pship_runs = max(0, curr_tot - prev_runs)
                curr_wkt_num = len(fow_list) + 1
                curr_wkt_label = wkt_ordinal[curr_wkt_num - 1] if curr_wkt_num <= len(wkt_ordinal) else f"{curr_wkt_num}th"

                p1_name = not_outs[0].get("name", "")
                p1_runs = not_outs[0].get("runs", "")
                p2_name = not_outs[1].get("name", "")
                p2_runs = not_outs[1].get("runs", "")

                partnerships.append({
                    "wicket": f"{curr_wkt_label} (Current)",
                    "wicketNumber": curr_wkt_num,
                    "runs": str(current_pship_runs),
                    "scoreAtFall": f"{curr_tot}*",
                    "overs": "Current",
                    "player1": p1_name,
                    "player1Runs": p1_runs,
                    "player2": p2_name,
                    "player2Runs": p2_runs,
                    "isCurrent": True,
                    "summary": f"{current_pship_runs}* runs unbroken ({p1_name} & {p2_name})"
                })

        return fow_list, partnerships

    def _process_matchcards(self, matchcards: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Group and clean batting, bowling, and partnerships by innings."""
        innings: Dict[str, Dict[str, Any]] = {}

        for card in matchcards:
            inn_num = str(card.get("inningsNumber", "1"))
            team_name = card.get("teamName", "")
            headline = card.get("headline", "")
            type_id = str(card.get("typeID", ""))

            if inn_num not in innings:
                innings[inn_num] = {
                    "inningsNumber": inn_num,
                    "teamName": team_name,
                    "runs": "",
                    "extras": "",
                    "total": "",
                    "batting": [],
                    "bowling": [],
                    "fow": [],
                    "partnerships": []
                }

            if team_name and not innings[inn_num]["teamName"]:
                innings[inn_num]["teamName"] = team_name

            if headline == "Batting" or type_id == "11":
                innings[inn_num]["teamName"] = team_name or innings[inn_num]["teamName"]
                innings[inn_num]["runs"] = card.get("runs", "")
                innings[inn_num]["extras"] = card.get("extras", "")
                innings[inn_num]["total"] = card.get("total", "")

                for p in card.get("playerDetails", []):
                    runs_val = p.get("runs", "0")
                    balls_val = p.get("ballsFaced", "0")
                    try:
                        r = float(runs_val)
                        b = float(balls_val)
                        sr = round((r / b) * 100, 2) if b > 0 else 0.0
                    except Exception:
                        sr = 0.0

                    innings[inn_num]["batting"].append({
                        "id": p.get("playerID", ""),
                        "name": p.get("playerName", "Batsman"),
                        "dismissal": p.get("dismissal", "not out"),
                        "isNotOut": ("not out" in p.get("dismissal", "").lower() or p.get("dismissal", "") == ""),
                        "runs": runs_val,
                        "balls": balls_val,
                        "fours": p.get("fours", "0"),
                        "sixes": p.get("sixes", "0"),
                        "strikeRate": sr,
                        "href": p.get("href", "")
                    })

            elif headline == "Bowling" or type_id == "12":
                for p in card.get("playerDetails", []):
                    ov_v = p.get("overs", "0")
                    con_v = p.get("conceded", "0")
                    raw_ec = p.get("economyRate", "")
                    calc_ec = compute_economy_rate(ov_v, con_v)
                    econ_final = calc_ec if (calc_ec != "0.00" or raw_ec in ["", "0", "0.00"]) else raw_ec

                    innings[inn_num]["bowling"].append({
                        "id": p.get("playerID", ""),
                        "name": p.get("playerName", "Bowler"),
                        "overs": ov_v,
                        "maidens": p.get("maidens", "0"),
                        "runs": con_v,
                        "wickets": p.get("wickets", "0"),
                        "economy": econ_final,
                        "nbw": p.get("nbw", ""),
                        "href": p.get("href", "")
                    })

            elif headline == "Partnerships" or type_id == "13":
                for p in card.get("playerDetails", []):
                    innings[inn_num]["partnerships"].append({
                        "wicket": p.get("partnershipWicketName", "Wkt"),
                        "runs": p.get("partnershipRuns", "0"),
                        "overs": p.get("partnershipOvers", "0.0"),
                        "player1": p.get("player1Name", "Player 1"),
                        "player1Runs": p.get("player1Runs", "0"),
                        "player2": p.get("player2Name", "Player 2"),
                        "player2Runs": p.get("player2Runs", "0"),
                        "isCurrent": False,
                        "summary": f"{p.get('partnershipRuns', '0')} runs ({p.get('player1Name', '')} & {p.get('player2Name', '')})"
                    })

        wkt_ordinal = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"]
        for inn in innings.values():
            batting = inn.get("batting", [])
            outs = []
            not_outs = []
            for b in batting:
                r_val = str(b.get("runs", "")).strip()
                d_val = str(b.get("dismissal", "")).lower().strip()
                is_out = any(d_val.startswith(k) or f" {k} " in f" {d_val} " for k in ["c ", "b ", "lbw", "run out", "st ", "hit wicket", "retired out", "caught", "bowled"])
                if is_out:
                    outs.append(b)
                elif "not out" in d_val or "batting" in d_val or "*" in d_val or (r_val != "" and d_val == ""):
                    not_outs.append(b)

            if not inn.get("fow") and outs:
                fow_list = []
                for idx, out_b in enumerate(outs):
                    wkt_num = idx + 1
                    wkt_label = wkt_ordinal[idx] if idx < len(wkt_ordinal) else f"{wkt_num}th"
                    fow_list.append({
                        "wicketNumber": wkt_num,
                        "wicket": wkt_label,
                        "score": f"Wkt {wkt_num}",
                        "runs": out_b.get("runs", "0"),
                        "overs": "",
                        "player": f"{out_b['name']} ({out_b.get('runs', '0')})"
                    })
                inn["fow"] = fow_list

            if not inn.get("partnerships"):
                pships = []
                curr_wkt_num = len(outs) + 1
                curr_wkt_label = wkt_ordinal[curr_wkt_num - 1] if curr_wkt_num <= len(wkt_ordinal) else f"{curr_wkt_num}th"
                if len(not_outs) >= 2:
                    b1, b2 = not_outs[0], not_outs[1]
                    try:
                        r_sum = int(float(b1.get("runs", 0))) + int(float(b2.get("runs", 0)))
                    except Exception:
                        r_sum = 0
                    pships.append({
                        "wicket": f"{curr_wkt_label} (Current)",
                        "wicketNumber": curr_wkt_num,
                        "runs": str(r_sum),
                        "scoreAtFall": "Current",
                        "overs": "Current",
                        "player1": b1["name"],
                        "player1Runs": b1.get("runs", "0"),
                        "player2": b2["name"],
                        "player2Runs": b2.get("runs", "0"),
                        "isCurrent": True,
                        "summary": f"{b1['name']} ({b1.get('runs', '0')}*) & {b2['name']} ({b2.get('runs', '0')}*)"
                    })
                elif len(not_outs) == 1:
                    b1 = not_outs[0]
                    pships.append({
                        "wicket": f"{curr_wkt_label} (Current)",
                        "wicketNumber": curr_wkt_num,
                        "runs": b1.get("runs", "0"),
                        "scoreAtFall": "Current",
                        "overs": "Current",
                        "player1": b1["name"],
                        "player1Runs": b1.get("runs", "0"),
                        "player2": "",
                        "player2Runs": "",
                        "isCurrent": True,
                        "summary": f"{b1['name']} ({b1.get('runs', '0')}*)"
                    })
                inn["partnerships"] = pships

            # Ensure rich, accurate extras calculation for this innings
            cur_ext = str(inn.get("extras", "")).strip()
            if cur_ext.startswith("("):
                nums = re.findall(r'\d+', cur_ext)
                if nums:
                    ext_sum = sum(int(n) for n in nums)
                    inn["extras"] = f"{ext_sum} {cur_ext}"
            elif re.match(r'^\d+\(', cur_ext):
                inn["extras"] = re.sub(r'^(\d+)\(', r'\1 (', cur_ext)
            elif not cur_ext or cur_ext == "0":
                # Only compute difference if all 10 wickets are down and diff <= 35
                if len(outs) >= 10:
                    b_sum = sum(int(b.get("runs", 0)) for b in inn.get("batting", []) if str(b.get("runs", "")).isdigit())
                    tot_s = str(inn.get("runs", "") or inn.get("total", ""))
                    m_tot = re.search(r"^(\d+)", tot_s)
                    if m_tot:
                        tot_n = int(m_tot.group(1))
                        diff = tot_n - b_sum
                        if 0 < diff <= 35:
                            inn["extras"] = str(diff)
                        else:
                            inn["extras"] = "0"
                else:
                    inn["extras"] = "0"

        return innings

    def _extract_scorecard_from_rosters(self, rosters_raw: List[Dict[str, Any]], header: Dict[str, Any]) -> Dict[str, Any]:
        """Build complete innings batting/bowling/extras/FOW/partnerships from ESPN rosters & header linescores."""
        if not rosters_raw or not isinstance(rosters_raw, list):
            return {}

        innings: Dict[str, Dict[str, Any]] = {}
        wkt_ordinal = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"]

        def _ensure_inn(inn_key: str, team_name: str = "") -> Dict[str, Any]:
            if inn_key not in innings:
                innings[inn_key] = {
                    "inningsNumber": inn_key,
                    "teamName": team_name,
                    "runs": "",
                    "wickets": "",
                    "overs": "",
                    "extras": "0",
                    "total": "",
                    "batting": [],
                    "bowling": [],
                    "fow": [],
                    "partnerships": []
                }
            if team_name and not innings[inn_key]["teamName"]:
                innings[inn_key]["teamName"] = team_name
            return innings[inn_key]

        for r_block in rosters_raw:
            if not isinstance(r_block, dict):
                continue
            t_info = r_block.get("team") or {}
            t_name = str(t_info.get("displayName") or t_info.get("name") or "").strip()

            for p_item in r_block.get("roster") or []:
                if not isinstance(p_item, dict):
                    continue
                ath = p_item.get("athlete") or {}
                p_id = str(ath.get("id", ""))
                p_name = str(ath.get("displayName") or ath.get("name") or "Player").strip()
                href = f"https://www.espncricinfo.com/ci/content/player/{p_id}.html" if p_id else ""

                for ls_period in p_item.get("linescores") or []:
                    if not isinstance(ls_period, dict):
                        continue
                    period_val = ls_period.get("period") or 1
                    for entry in ls_period.get("linescores") or []:
                        if not isinstance(entry, dict):
                            continue
                        stats_obj = entry.get("statistics") or {}
                        smap: Dict[str, Any] = {}
                        raw_vals: Dict[str, Any] = {}
                        for cat in stats_obj.get("categories") or []:
                            for st in (cat.get("stats") or []) if isinstance(cat, dict) else []:
                                if isinstance(st, dict) and st.get("name"):
                                    smap[st["name"]] = st.get("displayValue", st.get("value"))
                                    raw_vals[st["name"]] = st.get("value")

                        try:
                            inn_num_int = int(float(raw_vals.get("inningsNumber") or period_val or 1))
                        except Exception:
                            inn_num_int = 1
                        inn_key = str(max(1, inn_num_int))

                        try:
                            did_bat = int(float(raw_vals.get("batted") or 0)) == 1
                        except Exception:
                            did_bat = False

                        try:
                            did_bowl = int(float(raw_vals.get("bowled") or 0)) == 1
                        except Exception:
                            did_bowl = False

                        if did_bat:
                            inn_obj = _ensure_inn(inn_key, t_name)
                            try:
                                bat_pos = int(float(raw_vals.get("battingPosition") or entry.get("order") or 99))
                            except Exception:
                                bat_pos = 99

                            runs_v = str(smap.get("runs") if smap.get("runs") not in (None, "") else (raw_vals.get("runs") if raw_vals.get("runs") is not None else "0"))
                            balls_v = str(smap.get("ballsFaced") if smap.get("ballsFaced") not in (None, "") else (raw_vals.get("ballsFaced") if raw_vals.get("ballsFaced") is not None else "0"))
                            fours_v = str(smap.get("fours") if smap.get("fours") not in (None, "") else "0")
                            sixes_v = str(smap.get("sixes") if smap.get("sixes") not in (None, "") else "0")

                            try:
                                sr_raw = raw_vals.get("strikeRate")
                                if sr_raw not in (None, ""):
                                    sr_val = round(float(sr_raw), 2)
                                else:
                                    r_f, b_f = float(runs_v or 0), float(balls_v or 0)
                                    sr_val = round((r_f / b_f) * 100, 2) if b_f > 0 else 0.0
                            except Exception:
                                sr_val = 0.0

                            bat_meta = stats_obj.get("batting") or {}
                            out_det = bat_meta.get("outDetails") or {}
                            dism_txt = html.unescape(str(out_det.get("shortText") or "").strip())

                            try:
                                is_out = int(float(raw_vals.get("outs") or raw_vals.get("dismissal") or 0)) == 1
                            except Exception:
                                is_out = False

                            if not dism_txt:
                                if is_out:
                                    card_c = str(smap.get("dismissalCard") or "").strip().lower()
                                    bw_nm = str((out_det.get("bowler") or {}).get("displayName") or "").strip()
                                    if card_c and bw_nm:
                                        dism_txt = f"{card_c} {bw_nm}"
                                    elif card_c:
                                        dism_txt = card_c
                                    else:
                                        dism_txt = "out"
                                else:
                                    dism_txt = "not out"

                            is_not_out = (not is_out) or ("not out" in dism_txt.lower())
                            inn_obj["batting"].append({
                                "id": p_id,
                                "name": p_name,
                                "dismissal": dism_txt,
                                "isNotOut": is_not_out,
                                "runs": runs_v,
                                "balls": balls_v,
                                "fours": fours_v,
                                "sixes": sixes_v,
                                "strikeRate": sr_val,
                                "href": href,
                                "_pos": bat_pos
                            })

                        if did_bowl:
                            inn_obj = _ensure_inn(inn_key)
                            try:
                                bowl_pos = int(float(raw_vals.get("bowlingPosition") or entry.get("order") or 99))
                            except Exception:
                                bowl_pos = 99

                            ov_v = str(smap.get("overs") if smap.get("overs") not in (None, "") else "0")
                            md_v = str(smap.get("maidens") if smap.get("maidens") not in (None, "") else "0")
                            con_v = str(smap.get("conceded") if smap.get("conceded") not in (None, "") else "0")
                            wk_v = str(smap.get("wickets") if smap.get("wickets") not in (None, "") else "0")
                            ec_raw = smap.get("economyRate")
                            calc_ec = compute_economy_rate(ov_v, con_v)
                            econ_final = calc_ec if (calc_ec != "0.00" or ec_raw in ("", "0", "0.00", None)) else str(ec_raw)

                            try:
                                wd_i = int(float(raw_vals.get("wides") or 0))
                                nb_i = int(float(raw_vals.get("noballs") or 0))
                            except Exception:
                                wd_i, nb_i = 0, 0
                            nbw_parts = ([f"{nb_i}nb"] if nb_i > 0 else []) + ([f"{wd_i}w"] if wd_i > 0 else [])

                            inn_obj["bowling"].append({
                                "id": p_id,
                                "name": p_name,
                                "overs": ov_v,
                                "maidens": md_v,
                                "runs": con_v,
                                "wickets": wk_v,
                                "economy": econ_final,
                                "nbw": ", ".join(nbw_parts),
                                "href": href,
                                "_pos": bowl_pos
                            })

        if not innings:
            return {}

        # Deduplicate & sort batting/bowling by position inside each innings
        for inn_obj in innings.values():
            seen_bat = set()
            dedup_bat = []
            for b in sorted(inn_obj["batting"], key=lambda x: x.get("_pos", 99)):
                b.pop("_pos", None)
                k = b.get("id") or b.get("name", "").lower()
                if k not in seen_bat:
                    seen_bat.add(k)
                    dedup_bat.append(b)
            inn_obj["batting"] = dedup_bat

            seen_bowl = set()
            dedup_bowl = []
            for bw in sorted(inn_obj["bowling"], key=lambda x: x.get("_pos", 99)):
                bw.pop("_pos", None)
                k = bw.get("id") or bw.get("name", "").lower()
                if k not in seen_bowl:
                    seen_bowl.add(k)
                    dedup_bowl.append(bw)
            inn_obj["bowling"] = dedup_bowl

        # Enrich totals, extras, overs, FOW and partnerships from competitor linescores
        comp_0 = (header.get("competitions") or [{}])[0] if isinstance(header, dict) else {}
        for comp_raw in comp_0.get("competitors") or []:
            if not isinstance(comp_raw, dict):
                continue
            ct = comp_raw.get("team") or {}
            ct_name = str(ct.get("displayName") or ct.get("name") or "").strip()
            for ls in comp_raw.get("linescores") or []:
                if not isinstance(ls, dict):
                    continue
                if not (ls.get("isBatting") or ls.get("score") or (ls.get("runs") or 0) > 0):
                    continue
                p_key = str(ls.get("period") or 1)
                if p_key not in innings:
                    continue
                inn_obj = innings[p_key]
                if ct_name and not inn_obj["teamName"]:
                    inn_obj["teamName"] = ct_name

                st_map: Dict[str, Any] = {}
                for cat in (ls.get("statistics") or {}).get("categories") or []:
                    for st in (cat.get("stats") or []) if isinstance(cat, dict) else []:
                        if isinstance(st, dict) and st.get("name"):
                            st_map[st["name"]] = st.get("displayValue", st.get("value"))

                r_tot = ls.get("runs")
                w_tot = ls.get("wickets")
                ov_tot = ls.get("overs") or st_map.get("overs") or ""
                if r_tot is not None:
                    inn_obj["runs"] = f"{r_tot}/{w_tot}" if (w_tot is not None and int(w_tot) < 10) else str(r_tot)
                if w_tot is not None:
                    inn_obj["wickets"] = str(w_tot)
                if ov_tot != "":
                    inn_obj["overs"] = str(ov_tot)

                # Build total string cleanly (e.g. "150/5 (20.0 ov)")
                if inn_obj["runs"]:
                    inn_obj["total"] = f"{inn_obj['runs']} ({inn_obj['overs']} ov)" if inn_obj["overs"] else inn_obj["runs"]
                elif ls.get("score"):
                    inn_obj["total"] = str(ls["score"])

                # Build extras breakdown (b, lb, w, nb, p)
                ext_tot = str(st_map.get("extras") or "0")
                ext_parts = []
                for lbl, k_name in [("b", "byes"), ("lb", "legbyes"), ("w", "wides"), ("nb", "noballs"), ("p", "penalties")]:
                    try:
                        val_i = int(float(st_map.get(k_name) or 0))
                        if val_i > 0:
                            ext_parts.append(f"{lbl} {val_i}")
                    except Exception:
                        pass
                inn_obj["extras"] = f"{ext_tot} ({', '.join(ext_parts)})" if ext_parts else ext_tot

                # Parse partnerships if provided
                raw_pships = ls.get("partnerships") or []
                for ps in raw_pships:
                    if not isinstance(ps, dict):
                        continue
                    end_obj = ps.get("end") or {}
                    batsmen = ps.get("batsmen") or []
                    b1_nm = ((batsmen[0].get("athlete") or {}).get("displayName") or "") if len(batsmen) > 0 else ""
                    b2_nm = ((batsmen[1].get("athlete") or {}).get("displayName") or "") if len(batsmen) > 1 else ""
                    ps_runs = str(ps.get("runs") or "0")
                    w_nm = str(ps.get("wicketName") or f"{ps.get('wicketNumber', '')} Wkt").strip()
                    is_curr = str(ps.get("fowType", "")).lower() in ["end of innings", "not out", "current"]
                    inn_obj["partnerships"].append({
                        "wicket": w_nm,
                        "runs": ps_runs,
                        "overs": str(end_obj.get("overs") or ps.get("overs") or ""),
                        "player1": b1_nm,
                        "player2": b2_nm,
                        "isCurrent": is_curr,
                        "summary": f"{ps_runs} runs ({b1_nm} & {b2_nm})" if (b1_nm and b2_nm) else f"{ps_runs} runs"
                    })

                # Build FOW from dismissed batters paired with ESPN fow scores
                outs = [b for b in inn_obj["batting"] if not b.get("isNotOut")]
                raw_fow = ls.get("fow") or []
                for idx, f_item in enumerate(raw_fow):
                    if not isinstance(f_item, dict):
                        continue
                    w_num = f_item.get("wicketNumber") or (idx + 1)
                    f_runs = str(f_item.get("runs") or "0")
                    f_ov = str(f_item.get("wicketOver") or "")
                    if f_ov in ("0", "0.0", ""):
                        f_ov = ""
                    p_nm = outs[idx].get("name", "Batter") if idx < len(outs) else f"Wicket {w_num}"
                    w_ord = wkt_ordinal[w_num - 1] if isinstance(w_num, int) and 1 <= w_num <= len(wkt_ordinal) else f"{w_num}th"
                    inn_obj["fow"].append({
                        "wicket": w_num,
                        "wicketNumber": w_num,
                        "wicketLabel": w_ord,
                        "player": p_nm,
                        "score": f"{f_runs}-{w_num}",
                        "runs": f_runs,
                        "overs": f_ov
                    })

        # Return sorted by inningsNumber
        ordered = {}
        for k in sorted(innings.keys(), key=lambda x: int(x) if x.isdigit() else 99):
            ordered[k] = innings[k]
        return ordered

    def _normalize_crex_team_tokens(self, name: str, abbr: str = "") -> set:
        s = str(name or "").lower()
        s = s.replace("dera murad jamali", "dmj").replace("d.m. jamali", "dmj")
        s = re.sub(r'[^a-z0-9\s]', ' ', s)
        tokens = set(t for t in s.split() if t and t not in {"cricket", "team", "club", "xi", "men", "women"})
        if abbr:
            a_clean = re.sub(r'[^a-z0-9]', '', str(abbr).lower())
            if a_clean:
                tokens.add(a_clean)
        return tokens

    def _teams_roughly_match(self, n1: str, n2: str, a1: str = "", a2: str = "") -> bool:
        if not n1 or not n2:
            return False
        s1 = re.sub(r'[^a-z0-9]', '', n1.lower().replace("dera murad jamali", "dmj"))
        s2 = re.sub(r'[^a-z0-9]', '', n2.lower().replace("dera murad jamali", "dmj"))
        if s1 == s2 or (len(s1) >= 4 and (s1 in s2 or s2 in s1)):
            return True
        t1 = self._normalize_crex_team_tokens(n1, a1)
        t2 = self._normalize_crex_team_tokens(n2, a2)
        if not t1 or not t2:
            return False
        overlap = t1 & t2
        # Distinct nickname or shared multi-token overlap
        return len(overlap) >= 2 or any(len(tok) >= 4 for tok in overlap)

    def _get_crex_home_index(self) -> Dict[str, Any]:
        """Fetch and cache (45s) CREX live/recent match index for domestic fallback."""
        now = time.time()
        cached = getattr(self, "_crex_home_cache", None)
        if isinstance(cached, dict) and (now - cached.get("time", 0)) < 45:
            return cached.get("data", {})

        res_data: Dict[str, Any] = {"teams": {}, "slugs": {}, "matches": []}
        try:
            hdrs = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"}
            r = self.session.get("https://crex.com/", timeout=6, headers=hdrs)
            if r.status_code != 200:
                return res_data
            raw_html = html.unescape(r.text).replace("&q;", '"').replace("&a;", "&")

            slug_map: Dict[str, str] = {}
            for full_u in set(re.findall(r'/cricket-live-score/[A-Za-z0-9\-]+', raw_html)):
                mf = full_u.rsplit("-", 1)[-1]
                if mf:
                    slug_map[mf] = full_u
            res_data["slugs"] = slug_map

            m_ts = re.search(r'<script[^>]+id="app-root-state"[^>]*>(.*?)</script>', raw_html, re.S)
            if not m_ts:
                self._crex_home_cache = {"time": now, "data": res_data}
                return res_data

            ts = json.loads(m_ts.group(1))
            teams_map: Dict[str, Dict[str, str]] = {}
            for k, v in ts.items():
                if isinstance(v, dict) and isinstance(v.get("t"), list):
                    for t in v["t"]:
                        if isinstance(t, dict) and t.get("f_key") and t.get("n"):
                            teams_map[t["f_key"]] = {"name": t["n"], "short": t.get("sn", "")}
            res_data["teams"] = teams_map

            def _fmt_crex_score(raw_s: str) -> str:
                rs = str(raw_s or "").strip()
                if not rs:
                    return ""
                if "(" in rs and "ov" not in rs.lower():
                    rs = rs.rstrip(")") + " ov)"
                return rs

            seen_mf = set()
            for k, v in ts.items():
                if isinstance(v, dict):
                    for mk, mv in v.items():
                        if isinstance(mv, dict) and (mv.get("b") and mv.get("c")) and ("j" in mv or "res" in mv or mk in slug_map):
                            if mk in seen_mf:
                                continue
                            seen_mf.add(mk)
                            t1_info = teams_map.get(mv.get("b"), {})
                            t2_info = teams_map.get(mv.get("c"), {})
                            res_txt = str(mv.get("res") or "").replace("🏆", "").strip()
                            res_data["matches"].append({
                                "mf": mk,
                                "slug": slug_map.get(mk, ""),
                                "t1_code": mv.get("b", ""),
                                "t2_code": mv.get("c", ""),
                                "t1_name": t1_info.get("name", mv.get("b", "")),
                                "t1_short": t1_info.get("short", ""),
                                "t2_name": t2_info.get("name", mv.get("c", "")),
                                "t2_short": t2_info.get("short", ""),
                                "j_fmt": _fmt_crex_score(mv.get("j", "")),
                                "k_fmt": _fmt_crex_score(mv.get("k", "")),
                                "res": res_txt,
                                "is_completed": bool(res_txt and any(w in res_txt.lower() for w in ["won by", "tied", "draw", "no result", "abandoned"]))
                            })
        except Exception as e:
            logger.debug(f"CREX home index fetch error: {e}")

        self._crex_home_cache = {"time": now, "data": res_data}
        return res_data

    def _match_crex_home_entry(self, t1: str, t2: str, a1: str, a2: str, crex_idx: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        for cm in crex_idx.get("matches", []):
            c1n, c2n = cm.get("t1_name", ""), cm.get("t2_name", "")
            c1a, c2a = cm.get("t1_short", ""), cm.get("t2_short", "")
            if (self._teams_roughly_match(t1, c1n, a1, c1a) and self._teams_roughly_match(t2, c2n, a2, c2a)) or \
               (self._teams_roughly_match(t1, c2n, a1, c2a) and self._teams_roughly_match(t2, c1n, a2, c1a)):
                return cm
        return None

    @staticmethod
    def _balls_to_overs_str(balls_val: Any) -> str:
        try:
            b = int(float(balls_val))
            return f"{b // 6}.{b % 6}"
        except Exception:
            return "0.0"

    def _fetch_crex_match_payload(self, team1: str, team2: str, abbr1: str = "", abbr2: str = "") -> Optional[Dict[str, Any]]:
        """Fetch full scorecard, live crease, and ball-by-ball recent overs from CREX public JSON feeds."""
        try:
            crex_idx = self._get_crex_home_index()
            cm = self._match_crex_home_entry(team1, team2, abbr1, abbr2, crex_idx)
            if not cm:
                return None

            mf = cm["mf"]
            slug = cm.get("slug", "")
            hdrs = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"}

            p_map: Dict[str, str] = {}
            t_map: Dict[str, Dict[str, str]] = dict(crex_idx.get("teams", {}))
            sc4 = None
            sv3 = None

            if slug:
                for path_suffix in ["/match-scorecard", ""]:
                    try:
                        rm = self.session.get(f"https://crex.com{slug}{path_suffix}", timeout=6, headers=hdrs)
                        if rm.status_code == 200:
                            raw_m = html.unescape(rm.text).replace("&q;", '"').replace("&a;", "&")
                            m_ts = re.search(r'<script[^>]+id="app-root-state"[^>]*>(.*?)</script>', raw_m, re.S)
                            if m_ts:
                                ts_m = json.loads(m_ts.group(1))
                                for k2, v2 in ts_m.items():
                                    if "getHomeMapData" in k2 and isinstance(v2, dict):
                                        for p in v2.get("p", []):
                                            if p.get("f_key") and p.get("n"):
                                                p_map[p["f_key"]] = p["n"]
                                        for t in v2.get("t", []):
                                            if t.get("f_key") and t.get("n"):
                                                t_map[t["f_key"]] = {"name": t["n"], "short": t.get("sn", "")}
                                    elif "getSC4" in k2 and isinstance(v2, list) and not sc4:
                                        sc4 = v2
                                    elif "getSV3" in k2 and isinstance(v2, dict) and not sv3:
                                        sv3 = v2
                            if p_map:
                                break
                    except Exception:
                        pass

            # Always pull freshest SC4 & SV3 from goscorer endpoints if missing or live
            if not sc4 or not cm.get("is_completed"):
                try:
                    rsc = self.session.get(f"https://api.goscorer.com/api/v3/getSC4?key={mf}", timeout=5, headers=hdrs)
                    if rsc.status_code == 200 and rsc.json():
                        sc4 = rsc.json()
                except Exception:
                    pass
            if not sv3 or not cm.get("is_completed"):
                try:
                    rsv = self.session.get(f"https://api.goscorer.com/api/v3/getSV3?key={mf}", timeout=5, headers=hdrs)
                    if rsv.status_code == 200 and isinstance(rsv.json(), dict):
                        sv3 = rsv.json()
                except Exception:
                    pass

            if not sc4 or not isinstance(sc4, list):
                return None

            def _p_name(code: str) -> str:
                return p_map.get(code, code)

            def _t_name(code: str) -> str:
                return (t_map.get(code) or {}).get("name", code)

            wkt_ordinal = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th"]
            innings: Dict[str, Dict[str, Any]] = {}
            squads_map: Dict[str, List[Dict[str, Any]]] = {}

            for idx, inn_raw in enumerate(sc4):
                if not isinstance(inn_raw, dict):
                    continue
                inn_key = str(idx + 1)
                t_code = inn_raw.get("c", "")
                t_name = _t_name(t_code)

                # Parse score & overs from d ("150/10(118")
                d_str = str(inn_raw.get("d") or "")
                runs_s, wkts_s, balls_i, ov_s = "0", "0", 0, "0.0"
                m_d = re.match(r'^(\d+)/(\d+)\((\d+)', d_str)
                if m_d:
                    runs_s, wkts_s = m_d.group(1), m_d.group(2)
                    balls_i = int(m_d.group(3))
                    ov_s = self._balls_to_overs_str(balls_i)
                runs_display = runs_s if wkts_s == "10" else f"{runs_s}/{wkts_s}"
                total_fmt = f"{runs_display} ({ov_s} ov)" if ov_s != "0.0" else runs_display

                # Parse extras e ("0.3.2.1.0" -> b, lb, w, nb, p)
                e_parts = [int(x) if x.isdigit() else 0 for x in str(inn_raw.get("e") or "0.0.0.0.0").split(".")]
                while len(e_parts) < 5:
                    e_parts.append(0)
                ext_sum = sum(e_parts[:5])
                ext_lbls = [("b", e_parts[0]), ("lb", e_parts[1]), ("w", e_parts[2]), ("nb", e_parts[3]), ("p", e_parts[4])]
                ext_segs = [f"{lbl} {val}" for lbl, val in ext_lbls if val > 0]
                extras_str = f"{ext_sum} ({', '.join(ext_segs)})" if ext_segs else str(ext_sum)

                batting_list = []
                yet_to_bat = []
                fow_items = []
                team_players = []

                for b_raw in inn_raw.get("b") or []:
                    parts = str(b_raw).split("/")
                    mp = parts[0].split(".")
                    p_code = mp[0]
                    pname = _p_name(p_code)
                    if pname and not any(x["name"] == pname for x in team_players):
                        team_players.append({"id": p_code, "name": pname, "role": "Player", "headshot": ""})

                    if len(mp) < 3:
                        if pname and wkts_s != "10" and (len(batting_list) + len(yet_to_bat)) < 11:
                            yet_to_bat.append({"id": p_code, "name": pname})
                        continue

                    r_b = mp[1]
                    bl_b = mp[2]
                    f4_b = mp[3] if len(mp) > 3 else "0"
                    f6_b = mp[4] if len(mp) > 4 else "0"
                    try:
                        sr_b = round((float(r_b) / float(bl_b)) * 100, 2) if float(bl_b) > 0 else 0.0
                    except Exception:
                        sr_b = 0.0

                    is_out = len(mp) >= 9
                    dism_txt = "not out"
                    if is_out:
                        fow_ball = mp[5]
                        fow_team_runs = mp[6]
                        d_code = mp[7]
                        p1_code = mp[8]
                        p2_code = mp[9] if len(mp) > 9 else ""
                        p1_n = _p_name(p1_code)
                        p2_n = _p_name(p2_code) if p2_code else ""
                        if d_code == "1":
                            dism_txt = f"b {p1_n}"
                        elif d_code == "2":
                            dism_txt = f"c & b {p1_n}" if p1_code == p2_code else (f"c {p2_n} b {p1_n}" if p2_n else f"c sub b {p1_n}")
                        elif d_code == "4":
                            dism_txt = f"run out ({p2_n}/{p1_n})" if p2_n else f"run out ({p1_n})"
                        elif d_code == "5":
                            dism_txt = f"lbw b {p1_n}"
                        elif d_code == "8":
                            dism_txt = f"st †{p2_n} b {p1_n}" if p2_n else f"st b {p1_n}"
                        else:
                            dism_txt = f"out b {p1_n}" if p1_n else "out"

                        fow_ov = self._balls_to_overs_str(fow_ball)
                        try:
                            fow_sort_b = int(fow_ball)
                        except Exception:
                            fow_sort_b = 999
                        fow_items.append((fow_sort_b, pname, str(fow_team_runs), fow_ov))

                    batting_list.append({
                        "id": p_code,
                        "name": pname,
                        "dismissal": dism_txt,
                        "isNotOut": not is_out,
                        "runs": r_b,
                        "balls": bl_b,
                        "fours": f4_b,
                        "sixes": f6_b,
                        "strikeRate": sr_b,
                        "href": ""
                    })

                fow_list = []
                for f_idx, (_, fnm, f_sc, f_ov) in enumerate(sorted(fow_items, key=lambda x: x[0])):
                    w_n = f_idx + 1
                    w_ord = wkt_ordinal[w_n - 1] if w_n <= len(wkt_ordinal) else f"{w_n}th"
                    fow_list.append({
                        "wicket": w_n,
                        "wicketNumber": w_n,
                        "wicketLabel": w_ord,
                        "player": fnm,
                        "score": f"{f_sc}-{w_n}",
                        "runs": f_sc,
                        "overs": f_ov
                    })

                bowling_list = []
                for a_raw in inn_raw.get("a") or []:
                    ap = str(a_raw).split(".")
                    if len(ap) < 5:
                        continue
                    bw_code, bw_runs, bw_balls, bw_maid, bw_wkts = ap[0], ap[1], ap[2], ap[3], ap[4]
                    bw_ov = self._balls_to_overs_str(bw_balls)
                    bw_econ = compute_economy_rate(bw_ov, bw_runs)
                    bowling_list.append({
                        "id": bw_code,
                        "name": _p_name(bw_code),
                        "overs": bw_ov,
                        "maidens": bw_maid,
                        "runs": bw_runs,
                        "wickets": bw_wkts,
                        "economy": bw_econ,
                        "nbw": "",
                        "href": ""
                    })

                pships_list = []
                for ps_idx, ps_raw in enumerate(inn_raw.get("p") or []):
                    pp = str(ps_raw).split(".")
                    if len(pp) >= 8:
                        p1n, p2n = _p_name(pp[0]), _p_name(pp[3])
                        try:
                            tot_ps_r = int(pp[1]) + int(pp[4])
                        except Exception:
                            tot_ps_r = int(pp[6]) if pp[6].isdigit() else 0
                        w_ord = wkt_ordinal[ps_idx] if ps_idx < len(wkt_ordinal) else f"{ps_idx+1}th"
                        pships_list.append({
                            "wicket": w_ord,
                            "wicketNumber": ps_idx + 1,
                            "runs": str(tot_ps_r),
                            "overs": "",
                            "player1": p1n,
                            "player1Runs": pp[1],
                            "player2": p2n,
                            "player2Runs": pp[4],
                            "isCurrent": False,
                            "summary": f"{tot_ps_r} runs ({p1n} & {p2n})"
                        })

                innings[inn_key] = {
                    "inningsNumber": inn_key,
                    "teamName": t_name,
                    "runs": runs_display,
                    "wickets": wkts_s,
                    "overs": ov_s,
                    "extras": extras_str,
                    "total": total_fmt,
                    "batting": batting_list,
                    "bowling": bowling_list,
                    "yetToBat": yet_to_bat,
                    "fow": fow_list,
                    "partnerships": pships_list
                }
                if t_name and team_players:
                    squads_map[t_name] = team_players

            # Parse recentOvers + live_crease + status from sv3
            recent_overs = []
            recent_deliveries = []
            live_crease = None
            status_text = cm.get("res", "")
            is_completed = cm.get("is_completed", False)
            crr_out = ""

            if isinstance(sv3, dict) and sv3:
                if sv3.get("B"):
                    status_text = str(sv3["B"]).replace("🏆", "").strip()
                    if any(w in status_text.lower() for w in ["won by", "tied", "draw", "no result"]):
                        is_completed = True

                # Parse recent balls (rb) - CREX 'o' is already 1-based over number
                for o_idx, rb_item in enumerate(sv3.get("rb") or []):
                    if not isinstance(rb_item, dict):
                        continue
                    ov_num = max(1, int(rb_item.get("o", 1)))
                    balls_out = []
                    for b_i, b_obj in enumerate(rb_item.get("b") or []):
                        sym = str(b_obj.get("u") or "0").strip()
                        r_i = int(sym) if sym.isdigit() else 0
                        is_w = (sym.upper() == "W" or "W" in sym.upper() and "WD" not in sym.upper())
                        balls_out.append({
                            "ballNumber": b_i + 1,
                            "actual": float(f"{ov_num - 1}.{b_i + 1}"),
                            "symbol": sym,
                            "runs": r_i,
                            "isWicket": is_w,
                            "shortText": f"Over {ov_num}.{b_i+1}",
                            "text": ""
                        })
                    recent_overs.append({
                        "overNumber": ov_num,
                        "bowler": "",
                        "balls": balls_out,
                        "totalRuns": rb_item.get("r", 0),
                        "totalWickets": sum(1 for x in balls_out if x["isWicket"]),
                        "summary": f"{rb_item.get('r', 0)} runs"
                    })
                    if o_idx > 0:
                        recent_deliveries.append("|")
                    recent_deliveries.extend([b["symbol"] for b in balls_out])

                # Live batters/bowler from x, y, z
                batters_lc = []
                for idx_b, b_key in enumerate(["x", "y"]):
                    b_raw = str(sv3.get(b_key) or "").strip()
                    bp = b_raw.split(".")
                    if len(bp) >= 3 and bp[0]:
                        r_v, bl_v = bp[1], bp[2]
                        f4_v = bp[5] if len(bp) > 5 else "0"
                        f6_v = bp[6] if len(bp) > 6 else "0"
                        try:
                            sr_v = round((float(r_v) / float(bl_v)) * 100, 2) if float(bl_v) > 0 else 0.0
                        except Exception:
                            sr_v = 0.0
                        batters_lc.append({
                            "id": bp[0],
                            "name": _p_name(bp[0]),
                            "isStriker": (idx_b == 0),
                            "runs": r_v,
                            "balls": bl_v,
                            "fours": f4_v,
                            "sixes": f6_v,
                            "strikeRate": str(sr_v)
                        })

                bowler_lc = None
                z_raw = str(sv3.get("z") or "").strip()
                zp = z_raw.split(".")
                if len(zp) >= 4 and zp[0]:
                    z_ov = self._balls_to_overs_str(zp[2])
                    bowler_lc = {
                        "id": zp[0],
                        "name": _p_name(zp[0]),
                        "overs": z_ov,
                        "maidens": "0",
                        "runs": zp[1],
                        "wickets": zp[3],
                        "economy": compute_economy_rate(z_ov, zp[1])
                    }

                # Compute CRR from last innings
                if innings:
                    last_k = str(max(int(k) for k in innings.keys()))
                    last_inn = innings[last_k]
                    try:
                        ov_f = float(last_inn.get("overs", "0") or 0)
                        ov_whole = int(ov_f)
                        ov_rem = round((ov_f - ov_whole) * 10)
                        tot_balls = ov_whole * 6 + ov_rem
                        tot_r = int(re.match(r'^(\d+)', str(last_inn.get("runs", "0"))).group(1))
                        if tot_balls > 0:
                            crr_out = f"{(tot_r * 6.0 / tot_balls):.2f}"
                    except Exception:
                        pass

                pship_sv = str(sv3.get("s") or "").strip()
                pship_fmt = ""
                if "." in pship_sv:
                    sp = pship_sv.replace("*", "").split(".")
                    if len(sp) >= 2:
                        pship_fmt = f"{sp[0]} runs ({sp[1]}b)"

                if batters_lc or bowler_lc or recent_deliveries:
                    live_crease = {
                        "hasLiveCrease": bool(batters_lc or bowler_lc),
                        "batters": batters_lc,
                        "activeBowler": bowler_lc,
                        "partnerBowler": None,
                        "partnership": pship_fmt,
                        "lastWicket": "",
                        "fowList": innings.get(str(len(innings)), {}).get("fow", []) if innings else [],
                        "recentDeliveries": recent_deliveries,
                        "recentOvers": recent_overs,
                        "crr": crr_out
                    }

            squads_out = [
                {
                    "teamId": "",
                    "teamName": tn,
                    "teamLogo": "",
                    "playingXI": plist[:11],
                    "players": plist[:11],
                    "bench": plist[11:]
                }
                for tn, plist in squads_map.items()
            ]

            return {
                "innings": innings,
                "status_text": status_text,
                "is_completed": is_completed,
                "recent_overs": recent_overs,
                "live_crease": live_crease,
                "squads": squads_out,
                "crr": crr_out
            }
        except Exception as e:
            logger.debug(f"CREX scorecard fallback error: {e}")
            return None

    def _process_notes(self, notes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Clean and structure commentary notes, DRS reviews, and milestone events."""
        processed = []
        for note in notes:
            raw_text = note.get("text", "")
            if not raw_text and "items" in note:
                items = note.get("items", [])
                for itm in items:
                    t_list = itm.get("text", [])
                    raw_text += " ".join(t_list)

            clean_text = re.sub(r"<[^>]+>", "", raw_text).strip()
            if not clean_text:
                continue

            note_type = note.get("type", "general")
            day_num = note.get("dayNumber", "")

            category = "general"
            if "review" in clean_text.lower() or note_type == "review":
                category = "review"
            elif any(k in clean_text.lower() for k in ["drinks", "lunch", "tea", "stumps", "innings break"]):
                category = "break"
            elif any(k in clean_text.lower() for k in ["50 runs", "100 runs", "century", "half-century", "wicket", "wkts"]):
                category = "milestone"
            elif note_type == "toss":
                category = "toss"

            processed.append({
                "type": note_type,
                "category": category,
                "day": day_num,
                "text": clean_text,
                "raw": raw_text
            })

        return processed

    def _process_rosters(self, rosters: List[Dict[str, Any]], full_squads: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
        """Extract full squads with Playing XI and Bench (Cricbuzz style) with captain & keeper details."""
        if full_squads is None:
            full_squads = []

        squads = []
        for r in rosters:
            team_info = r.get("team", {})
            team_id = str(team_info.get("id", ""))
            team_name = team_info.get("displayName", team_info.get("name", "Team"))
            team_logo = extract_safe_logo(team_info)

            playing_xi = []
            playing_ids = set()
            playing_names = set()

            for athlete_item in r.get("roster", []):
                ath = athlete_item.get("athlete", {})
                pos = athlete_item.get("position") or ath.get("position") or {}
                pos_id = pos.get("id", "") if isinstance(pos, dict) else ""
                pos_name = pos.get("name", "Player") if isinstance(pos, dict) else str(pos)
                if pos_name in ["Unknown", "UKN"]:
                    pos_name = "Player"

                explicit_keeper = bool(athlete_item.get("keeper") or ath.get("keeper"))
                is_capt = bool(athlete_item.get("captain") or ath.get("captain"))
                is_wk = bool(
                    explicit_keeper or 
                    ath.get("wicketKeeper") or pos_id in ["WK", "WBT"] or 
                    "wicketkeeper" in str(pos_name).lower()
                )

                p_id = str(ath.get("id", ""))
                p_name = ath.get("displayName", ath.get("name", "Player"))
                if p_id:
                    playing_ids.add(p_id)
                if p_name:
                    playing_names.add(p_name.strip().lower())

                headshot = ath.get("headshot", {}).get("href", "") if isinstance(ath.get("headshot"), dict) else str(ath.get("headshot") or "")

                playing_xi.append({
                    "id": p_id,
                    "name": p_name,
                    "shortName": ath.get("shortName", ""),
                    "jersey": ath.get("jersey", ""),
                    "role": pos_name,
                    "captain": is_capt,
                    "wicketKeeper": is_wk,
                    "headshot": headshot,
                    "_explicit_keeper": explicit_keeper,
                    "_pos_id": pos_id
                })

            # Strict cap: Playing XI must have exactly 11 players (move excess substitutes to bench)
            bench_from_roster = []
            if len(playing_xi) > 11:
                bench_from_roster = playing_xi[11:]
                playing_xi = playing_xi[:11]
                playing_ids = {p["id"] for p in playing_xi if p.get("id")}
                playing_names = {p["name"].strip().lower() for p in playing_xi if p.get("name")}

            # Match full squad from ESPN 'squads' array
            matched_sq = next(
                (sq for sq in full_squads if str(sq.get("team", {}).get("id", "")) == team_id or 
                 sq.get("team", {}).get("displayName", "").lower() == team_name.lower()), 
                None
            )
            bench_players = list(bench_from_roster)
            if matched_sq:
                for ath in matched_sq.get("athletes", []):
                    p_id = str(ath.get("id", ""))
                    p_name = ath.get("displayName", ath.get("name", "Player"))
                    clean_name = p_name.strip().lower()

                    if p_id in playing_ids or clean_name in playing_names:
                        # Synchronize captain / keeper back to playing XI if full squad has it
                        for px in playing_xi:
                            if px["id"] == p_id or px["name"].strip().lower() == clean_name:
                                if ath.get("captain"):
                                    px["captain"] = True
                                if ath.get("keeper"):
                                    px["wicketKeeper"] = True
                                    px["_explicit_keeper"] = True
                        continue

                    pos = ath.get("position", {})
                    pos_id = pos.get("id", "") if isinstance(pos, dict) else ""
                    pos_name = pos.get("name", "Player") if isinstance(pos, dict) else str(pos)
                    if pos_name in ["Unknown", "UKN"]:
                        pos_name = "Player"

                    is_capt = bool(ath.get("captain"))
                    is_wk = bool(ath.get("keeper") or pos_id in ["WK", "WBT"] or "wicketkeeper" in str(pos_name).lower())
                    headshot = ath.get("headshot", {}).get("href", "") if isinstance(ath.get("headshot"), dict) else str(ath.get("headshot") or "")

                    bench_players.append({
                        "id": p_id,
                        "name": p_name,
                        "shortName": ath.get("shortName", ""),
                        "jersey": ath.get("jersey", ""),
                        "role": pos_name,
                        "captain": is_capt,
                        "wicketKeeper": is_wk,
                        "headshot": headshot
                    })

            # Strict cricket rule: Each team has strictly at most ONE official wicketkeeper in the Playing XI!
            keepers_in_xi = [p for p in playing_xi if p.get("wicketKeeper")]
            if len(keepers_in_xi) > 1:
                # 1. Prefer player with explicit keeper flag from match roster (athlete_item.get('keeper') is True)
                # 2. Prefer specific 'WK' (Wicketkeeper) role over 'WBT' (Wicketkeeper-batter) / Allrounder
                # 3. Fallback to first keeper in the XI
                primary_wk = next((p for p in keepers_in_xi if p.get("_explicit_keeper")), None)
                if not primary_wk:
                    primary_wk = next((p for p in keepers_in_xi if p.get("_pos_id") == "WK"), None)
                chosen_wk = primary_wk or keepers_in_xi[0]

                for p in playing_xi:
                    if p.get("wicketKeeper") and p is not chosen_wk:
                        p["wicketKeeper"] = False

            # Clean up internal helper flags
            for p in playing_xi:
                p.pop("_explicit_keeper", None)
                p.pop("_pos_id", None)

            squads.append({
                "teamId": team_id,
                "teamName": team_name,
                "teamLogo": team_logo,
                "playingXI": playing_xi,
                "bench": bench_players,
                "players": playing_xi,
                "fullSquad": playing_xi + bench_players
            })

        # Fallback: If rosters list was empty, populate from full_squads
        if not squads and full_squads:
            for sq in full_squads:
                team_info = sq.get("team", {})
                team_id = str(team_info.get("id", ""))
                team_name = team_info.get("displayName", team_info.get("name", "Team"))
                team_logo = extract_safe_logo(team_info)
                athletes = sq.get("athletes", [])
                p_list = []
                for ath in athletes:
                    pos = ath.get("position", {})
                    pos_id = pos.get("id", "") if isinstance(pos, dict) else ""
                    pos_name = pos.get("name", "Player") if isinstance(pos, dict) else str(pos)
                    if pos_name in ["Unknown", "UKN"]:
                        pos_name = "Player"
                    p_list.append({
                        "id": str(ath.get("id", "")),
                        "name": ath.get("displayName", ath.get("name", "Player")),
                        "shortName": ath.get("shortName", ""),
                        "jersey": ath.get("jersey", ""),
                        "role": pos_name,
                        "captain": bool(ath.get("captain")),
                        "wicketKeeper": bool(ath.get("keeper") or pos_id in ["WK", "WBT"] or "wicketkeeper" in str(pos_name).lower()),
                        "headshot": ath.get("headshot", {}).get("href", "") if isinstance(ath.get("headshot"), dict) else str(ath.get("headshot") or "")
                    })
                
                px_fallback = p_list[:11]
                keepers_fb = [p for p in px_fallback if p.get("wicketKeeper")]
                if len(keepers_fb) > 1:
                    chosen_fb = next((p for p in keepers_fb if p.get("role") == "Wicketkeeper"), keepers_fb[0])
                    for p in px_fallback:
                        if p.get("wicketKeeper") and p is not chosen_fb:
                            p["wicketKeeper"] = False

                squads.append({
                    "teamId": team_id,
                    "teamName": team_name,
                    "teamLogo": team_logo,
                    "playingXI": px_fallback,
                    "bench": p_list[11:],
                    "players": px_fallback,
                    "fullSquad": p_list
                })

        # Global sanity check: Guarantee no team's playingXI has multiple wicketkeepers
        for sq in squads:
            px = sq.get("playingXI", [])
            wks = [p for p in px if p.get("wicketKeeper")]
            if len(wks) > 1:
                for p in wks[1:]:
                    p["wicketKeeper"] = False

        return squads

    def _generate_analytics(self, innings_data: Dict[str, Any], competitors: List[Dict[str, Any]], squads: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Compute advanced charts, partnership breakdowns, bowler efficiency, and top performers."""
        top_batsmen = []
        top_bowlers = []
        partnership_charts = []
        runs_distribution = []

        for inn_key, inn in innings_data.items():
            team = inn.get("teamName", f"Innings {inn_key}")
            
            # Top Batsmen
            for b in inn.get("batting", []):
                try:
                    r = int(float(b.get("runs", 0)))
                    top_batsmen.append({
                        "name": b["name"],
                        "team": team,
                        "runs": r,
                        "balls": int(float(b.get("balls", 0))),
                        "sr": b["strikeRate"],
                        "fours": int(float(b.get("fours", 0))),
                        "sixes": int(float(b.get("sixes", 0)))
                    })
                except Exception:
                    pass

            # Top Bowlers
            for bw in inn.get("bowling", []):
                try:
                    wkts = int(float(bw.get("wickets", 0)))
                    runs_conceded = int(float(bw.get("runs", 0)))
                    econ = float(bw.get("economy", 0.0))
                    top_bowlers.append({
                        "name": bw["name"],
                        "overs": bw.get("overs", "0"),
                        "maidens": int(float(bw.get("maidens", 0))),
                        "wickets": wkts,
                        "runs": runs_conceded,
                        "economy": econ
                    })
                except Exception:
                    pass

            # Partnerships Chart Data
            p_data = []
            for p in inn.get("partnerships", []):
                try:
                    p_data.append({
                        "wicket": p["wicket"],
                        "runs": int(float(p["runs"])),
                        "pair": f"{p['player1']} ({p['player1Runs']}) & {p['player2']} ({p['player2Runs']})" if p.get('player2') else p['player1']
                    })
                except Exception:
                    pass
            if p_data:
                partnership_charts.append({
                    "innings": inn_key,
                    "team": team,
                    "partnerships": p_data
                })

            # Run Distribution Doughnut
            dist = []
            for b in inn.get("batting", []):
                try:
                    r = int(float(b.get("runs", 0)))
                    if r > 0:
                        dist.append({"player": b["name"], "runs": r})
                except Exception:
                    pass
            if dist:
                runs_distribution.append({
                    "innings": inn_key,
                    "team": team,
                    "data": dist
                })

        # Sort top performers
        top_batsmen.sort(key=lambda x: x["runs"], reverse=True)
        top_bowlers.sort(key=lambda x: (x["wickets"], -x["economy"]), reverse=True)

        return {
            "topBatsmen": top_batsmen[:10],
            "topBowlers": top_bowlers[:10],
            "partnerships": partnership_charts,
            "runsDistribution": runs_distribution
        }

    def search_players(self, query: str) -> List[Dict[str, Any]]:
        """Search for any cricket player worldwide via ESPN API."""
        if not query or len(query.strip()) < 2:
            return []
        q_clean = query.strip()
        cache_key = f"player_search_{q_clean.lower()}"
        cached = self._get_cached(cache_key)
        if cached:
            return cached

        url = f"https://site.web.api.espn.com/apis/search/v2?query={requests.utils.quote(q_clean)}&sport=cricket&limit=15"
        try:
            r = self.session.get(url, timeout=5)
            if r.status_code != 200:
                return []
            data = r.json()
            players = []
            seen_ids = set()
            for res_group in data.get("results", []):
                for item in res_group.get("contents", []):
                    uid = str(item.get("uid", ""))
                    m = re.search(r's:200~a:(\d+)', uid)
                    pid = m.group(1) if m else None
                    if not pid and item.get("sportId") == 200:
                        pid = str(item.get("athleteId") or item.get("id"))
                    
                    if pid and pid not in seen_ids:
                        seen_ids.add(pid)
                        name = item.get("displayName") or item.get("name")
                        desc = item.get("description", "Cricket Player")
                        img = item.get("image", {}).get("default") or f"https://a.espncdn.com/i/headshots/cricket/players/full/{pid}.png"
                        players.append({
                            "id": pid,
                            "name": name,
                            "description": desc,
                            "headshot": img,
                            "team": item.get("team", {}).get("displayName") if isinstance(item.get("team"), dict) else desc
                        })
            self._set_cached(cache_key, players)
            return players
        except Exception:
            return []

    def get_player_profile(self, player_id: str, player_name: str = "") -> Optional[Dict[str, Any]]:
        """Fetch detailed player profile, physical attributes, roles, and bio for any player."""
        pid = str(player_id or "").strip()
        
        # If player_id is missing or non-numeric, attempt search resolution by player_name
        if (not pid or not pid.isdigit() or pid == "0") and player_name:
            search_res = self.search_players(player_name)
            if search_res:
                pid = search_res[0]["id"]

        if not pid or not pid.isdigit():
            return None

        cache_key = f"player_profile_{pid}"
        cached = self._get_cached(cache_key)
        if cached:
            return cached

        url = f"https://site.web.api.espn.com/apis/common/v3/sports/cricket/athletes/{pid}"
        try:
            r = self.session.get(url, timeout=5)
            if r.status_code != 200:
                return None
            data = r.json()
            ath = data.get("athlete", {})
            if not ath:
                return None

            team = ath.get("team", {})
            pos = ath.get("position", {})
            bat_list = ath.get("batStyle") or []
            bowl_list = ath.get("bowlStyle") or []
            bat_style = bat_list[0].get("description") if (bat_list and isinstance(bat_list[0], dict)) else None
            bowl_style = bowl_list[0].get("description") if (bowl_list and isinstance(bowl_list[0], dict)) else None

            profile = {
                "id": str(ath.get("id", pid)),
                "name": ath.get("displayName") or ath.get("fullName") or ath.get("shortName") or player_name,
                "fullName": ath.get("fullName") or ath.get("displayName"),
                "shortName": ath.get("shortName") or ath.get("displayName"),
                "headshot": (ath.get("headshot") or {}).get("href") or f"https://a.espncdn.com/i/headshots/cricket/players/full/{pid}.png",
                "team": {
                    "name": team.get("displayName") or team.get("name", ""),
                    "abbr": team.get("abbreviation", ""),
                    "logo": extract_safe_logo(team, team.get("id")),
                    "color": team.get("color", "#059669")
                },
                "role": pos.get("name", "Cricket Player"),
                "age": ath.get("age"),
                "dob": ath.get("displayDOB"),
                "battingStyle": bat_style or "N/A",
                "bowlingStyle": bowl_style or "N/A",
                "gender": ath.get("gender"),
                "relations": [f"{rel.get('displayName')} ({rel.get('relation')})" for rel in ath.get("relations", []) if rel.get("displayName")],
                "cricinfoUrl": f"https://www.espncricinfo.com/ci/content/player/{pid}.html"
            }
            self._set_cached(cache_key, profile)
            return profile
        except Exception:
            return None

    def get_latest_news(self) -> List[Dict[str, Any]]:
        """Fetch real-time breaking cricket news from ESPN Cricinfo RSS & article stream."""
        cache_key = "latest_cricket_news"
        cached = self._get_cached(cache_key)
        if cached:
            return cached

        url = "https://www.espncricinfo.com/rss/content/story/feeds/0.xml"
        try:
            import xml.etree.ElementTree as ET
            r = self.session.get(url, timeout=5)
            if r.status_code != 200:
                return []
            root = ET.fromstring(r.content)
            items = root.findall(".//item")
            news_list = []
            for it in items[:30]:
                title = it.find("title").text if it.find("title") is not None else ""
                link = it.find("link").text if it.find("link") is not None else ""
                desc = it.find("description").text if it.find("description") is not None else ""
                pub = it.find("pubDate").text if it.find("pubDate") is not None else ""
                clean_desc = re.sub(r'<[^>]+>', '', desc).strip()
                cat = "News"
                t_low = title.lower()
                if any(w in t_low for w in ["won", "lead", "defeat", "beat", "victory", "stumps", "draw", "century", "wicket"]):
                    cat = "Match Report"
                elif any(w in t_low for w in ["interview", "says", "speaks", "claim", "reveals", "opens up"]):
                    cat = "Interview"
                elif any(w in t_low for w in ["preview", "review", "tactics", "stats", "analysis", "record"]):
                    cat = "Features"

                news_list.append({
                    "title": title,
                    "description": clean_desc,
                    "link": link,
                    "pubDate": pub,
                    "category": cat,
                    "source": "ESPN Cricinfo"
                })
            self._set_cached(cache_key, news_list)
            return news_list
        except Exception:
            return []

    def get_icc_rankings(self) -> Dict[str, Any]:
        """Return official ICC Team, Batter, Bowler, and All-Rounder Rankings across Test, ODI, and T20I formats."""
        return {
            "teams": {
                "test": [
                    {"rank": 1, "team": "Australia", "matches": 34, "points": 4284, "rating": 126, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/2.png"},
                    {"rank": 2, "team": "South Africa", "matches": 24, "points": 2856, "rating": 119, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3.png"},
                    {"rank": 3, "team": "New Zealand", "matches": 28, "points": 2968, "rating": 106, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/5.png"},
                    {"rank": 4, "team": "India", "matches": 36, "points": 3780, "rating": 105, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png"},
                    {"rank": 5, "team": "England", "matches": 42, "points": 4284, "rating": 102, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1.png"},
                    {"rank": 6, "team": "Sri Lanka", "matches": 26, "points": 2340, "rating": 90, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/8.png"},
                    {"rank": 7, "team": "Pakistan", "matches": 27, "points": 2322, "rating": 86, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/7.png"},
                    {"rank": 8, "team": "West Indies", "matches": 29, "points": 2233, "rating": 77, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/4.png"},
                    {"rank": 9, "team": "Bangladesh", "matches": 25, "points": 1650, "rating": 66, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/25.png"},
                    {"rank": 10, "team": "Zimbabwe", "matches": 12, "points": 384, "rating": 32, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/9.png"}
                ],
                "odi": [
                    {"rank": 1, "team": "India", "matches": 48, "points": 5568, "rating": 116, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png"},
                    {"rank": 2, "team": "Australia", "matches": 40, "points": 4480, "rating": 112, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/2.png"},
                    {"rank": 3, "team": "South Africa", "matches": 34, "points": 3468, "rating": 102, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3.png"},
                    {"rank": 4, "team": "Pakistan", "matches": 36, "points": 3636, "rating": 101, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/7.png"},
                    {"rank": 5, "team": "New Zealand", "matches": 38, "points": 3800, "rating": 100, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/5.png"},
                    {"rank": 6, "team": "England", "matches": 36, "points": 3420, "rating": 95, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1.png"},
                    {"rank": 7, "team": "Sri Lanka", "matches": 42, "points": 3906, "rating": 93, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/8.png"},
                    {"rank": 8, "team": "Afghanistan", "matches": 30, "points": 2520, "rating": 84, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/40.png"},
                    {"rank": 9, "team": "Bangladesh", "matches": 38, "points": 2964, "rating": 78, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/25.png"},
                    {"rank": 10, "team": "West Indies", "matches": 35, "points": 2590, "rating": 74, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/4.png"}
                ],
                "t20i": [
                    {"rank": 1, "team": "India", "matches": 72, "points": 19296, "rating": 268, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png"},
                    {"rank": 2, "team": "England", "matches": 52, "points": 13936, "rating": 268, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1.png"},
                    {"rank": 3, "team": "Australia", "matches": 48, "points": 12480, "rating": 260, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/2.png"},
                    {"rank": 4, "team": "West Indies", "matches": 56, "points": 14000, "rating": 250, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/4.png"},
                    {"rank": 5, "team": "South Africa", "matches": 46, "points": 11316, "rating": 246, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3.png"},
                    {"rank": 6, "team": "New Zealand", "matches": 56, "points": 13440, "rating": 240, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/5.png"},
                    {"rank": 7, "team": "Pakistan", "matches": 58, "points": 13572, "rating": 234, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/7.png"},
                    {"rank": 8, "team": "Sri Lanka", "matches": 48, "points": 11040, "rating": 230, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/8.png"},
                    {"rank": 9, "team": "Bangladesh", "matches": 50, "points": 11250, "rating": 225, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/25.png"},
                    {"rank": 10, "team": "Afghanistan", "matches": 44, "points": 9680, "rating": 220, "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/40.png"}
                ]
            },
            "batters": {
                "test": [
                    {"rank": 1, "player": "Harry Brook", "id": "920807", "team": "ENG", "rating": 874},
                    {"rank": 2, "player": "Joe Root", "id": "303669", "team": "ENG", "rating": 850},
                    {"rank": 3, "player": "Kane Williamson", "id": "277906", "team": "NZ", "rating": 832},
                    {"rank": 4, "player": "Travis Head", "id": "530011", "team": "AUS", "rating": 811},
                    {"rank": 5, "player": "Yashasvi Jaiswal", "id": "1151278", "team": "IND", "rating": 792},
                    {"rank": 6, "player": "Steve Smith", "id": "267192", "team": "AUS", "rating": 785},
                    {"rank": 7, "player": "Marnus Labuschagne", "id": "787987", "team": "AUS", "rating": 752},
                    {"rank": 8, "player": "Daryl Mitchell", "id": "381743", "team": "NZ", "rating": 742},
                    {"rank": 9, "player": "Usman Khawaja", "id": "325827", "team": "AUS", "rating": 728},
                    {"rank": 10, "player": "Babar Azam", "id": "348144", "team": "PAK", "rating": 709}
                ],
                "odi": [
                    {"rank": 1, "player": "Shubman Gill", "id": "1070173", "team": "IND", "rating": 801},
                    {"rank": 2, "player": "Babar Azam", "id": "348144", "team": "PAK", "rating": 785},
                    {"rank": 3, "player": "Rohit Sharma", "id": "34102", "team": "IND", "rating": 765},
                    {"rank": 4, "player": "Virat Kohli", "id": "253802", "team": "IND", "rating": 746},
                    {"rank": 5, "player": "Harry Tector", "id": "931793", "team": "IRE", "rating": 737},
                    {"rank": 6, "player": "Daryl Mitchell", "id": "381743", "team": "NZ", "rating": 728},
                    {"rank": 7, "player": "David Warner", "id": "219885", "team": "AUS", "rating": 712},
                    {"rank": 8, "player": "Charith Asalanka", "id": "784367", "team": "SL", "rating": 705},
                    {"rank": 9, "player": "Shreyas Iyer", "id": "642519", "team": "IND", "rating": 698},
                    {"rank": 10, "player": "Heinrich Klaasen", "id": "438691", "team": "SA", "rating": 686}
                ],
                "t20i": [
                    {"rank": 1, "player": "Travis Head", "id": "530011", "team": "AUS", "rating": 855},
                    {"rank": 2, "player": "Phil Salt", "id": "648835", "team": "ENG", "rating": 816},
                    {"rank": 3, "player": "Suryakumar Yadav", "id": "446507", "team": "IND", "rating": 805},
                    {"rank": 4, "player": "Yashasvi Jaiswal", "id": "1151278", "team": "IND", "rating": 757},
                    {"rank": 5, "player": "Babar Azam", "id": "348144", "team": "PAK", "rating": 755},
                    {"rank": 6, "player": "Mohammad Rizwan", "id": "323389", "team": "PAK", "rating": 746},
                    {"rank": 7, "player": "Jos Buttler", "id": "308967", "team": "ENG", "rating": 726},
                    {"rank": 8, "player": "Ruturaj Gaikwad", "id": "1060380", "team": "IND", "rating": 696},
                    {"rank": 9, "player": "Nicholas Pooran", "id": "604302", "team": "WI", "rating": 688},
                    {"rank": 10, "player": "Rinku Singh", "id": "723105", "team": "IND", "rating": 664}
                ]
            },
            "bowlers": {
                "test": [
                    {"rank": 1, "player": "Mitchell Starc", "id": "311592", "team": "AUS", "rating": 872},
                    {"rank": 2, "player": "Jasprit Bumrah", "id": "625383", "team": "IND", "rating": 862},
                    {"rank": 3, "player": "Kagiso Rabada", "id": "550215", "team": "SA", "rating": 851},
                    {"rank": 4, "player": "Josh Hazlewood", "id": "288284", "team": "AUS", "rating": 847},
                    {"rank": 5, "player": "Pat Cummins", "id": "489889", "team": "AUS", "rating": 820},
                    {"rank": 6, "player": "Ravichandran Ashwin", "id": "26421", "team": "IND", "rating": 805},
                    {"rank": 7, "player": "Prabath Jayasuriya", "id": "489889", "team": "SL", "rating": 792},
                    {"rank": 8, "player": "Nathan Lyon", "id": "272279", "team": "AUS", "rating": 786},
                    {"rank": 9, "player": "Shaheen Shah Afridi", "id": "1072461", "team": "PAK", "rating": 733},
                    {"rank": 10, "player": "Ravindra Jadeja", "id": "234675", "team": "IND", "rating": 712}
                ],
                "odi": [
                    {"rank": 1, "player": "Keshav Maharaj", "id": "267724", "team": "SA", "rating": 695},
                    {"rank": 2, "player": "Rashid Khan", "id": "793463", "team": "AFG", "rating": 668},
                    {"rank": 3, "player": "Kuldeep Yadav", "id": "559241", "team": "IND", "rating": 665},
                    {"rank": 4, "player": "Jasprit Bumrah", "id": "625383", "team": "IND", "rating": 652},
                    {"rank": 5, "player": "Bernard Scholtz", "id": "315286", "team": "NAM", "rating": 642},
                    {"rank": 6, "player": "Mohammed Siraj", "id": "940973", "team": "IND", "rating": 638},
                    {"rank": 7, "player": "Shaheen Shah Afridi", "id": "1072461", "team": "PAK", "rating": 630},
                    {"rank": 8, "player": "Adam Zampa", "id": "379504", "team": "AUS", "rating": 626},
                    {"rank": 9, "player": "Trent Boult", "id": "277912", "team": "NZ", "rating": 622},
                    {"rank": 10, "player": "Josh Hazlewood", "id": "288284", "team": "AUS", "rating": 618}
                ],
                "t20i": [
                    {"rank": 1, "player": "Adil Rashid", "id": "244497", "team": "ENG", "rating": 721},
                    {"rank": 2, "player": "Akeal Hosein", "id": "530812", "team": "WI", "rating": 695},
                    {"rank": 3, "player": "Rashid Khan", "id": "793463", "team": "AFG", "rating": 668},
                    {"rank": 4, "player": "Wanindu Hasaranga", "id": "784379", "team": "SL", "rating": 663},
                    {"rank": 5, "player": "Arshdeep Singh", "id": "1125976", "team": "IND", "rating": 654},
                    {"rank": 6, "player": "Anrich Nortje", "id": "481979", "team": "SA", "rating": 642},
                    {"rank": 7, "player": "Ravi Bishnoi", "id": "1175441", "team": "IND", "rating": 639},
                    {"rank": 8, "player": "Fazalhaq Farooqi", "id": "974175", "team": "AFG", "rating": 636},
                    {"rank": 9, "player": "Axar Patel", "id": "554691", "team": "IND", "rating": 631},
                    {"rank": 10, "player": "Maheesh Theekshana", "id": "1138316", "team": "SL", "rating": 625}
                ]
            },
            "allrounders": {
                "test": [
                    {"rank": 1, "player": "Ravindra Jadeja", "id": "234675", "team": "IND", "rating": 420},
                    {"rank": 2, "player": "Ravichandran Ashwin", "id": "26421", "team": "IND", "rating": 322},
                    {"rank": 3, "player": "Shakib Al Hasan", "id": "56143", "team": "BAN", "rating": 290},
                    {"rank": 4, "player": "Joe Root", "id": "303669", "team": "ENG", "rating": 275},
                    {"rank": 5, "player": "Jason Holder", "id": "391485", "team": "WI", "rating": 260},
                    {"rank": 6, "player": "Axar Patel", "id": "554691", "team": "IND", "rating": 252},
                    {"rank": 7, "player": "Ben Stokes", "id": "311158", "team": "ENG", "rating": 240},
                    {"rank": 8, "player": "Pat Cummins", "id": "489889", "team": "AUS", "rating": 235},
                    {"rank": 9, "player": "Marco Jansen", "id": "696401", "team": "SA", "rating": 228},
                    {"rank": 10, "player": "Mehidy Hasan Miraz", "id": "629063", "team": "BAN", "rating": 220}
                ],
                "odi": [
                    {"rank": 1, "player": "Mohammad Nabi", "id": "25913", "team": "AFG", "rating": 316},
                    {"rank": 2, "player": "Sikandar Raza", "id": "299572", "team": "ZIM", "rating": 288},
                    {"rank": 3, "player": "Shakib Al Hasan", "id": "56143", "team": "BAN", "rating": 280},
                    {"rank": 4, "player": "Rashid Khan", "id": "793463", "team": "AFG", "rating": 255},
                    {"rank": 5, "player": "Glenn Maxwell", "id": "325026", "team": "AUS", "rating": 248},
                    {"rank": 6, "player": "Ravindra Jadeja", "id": "234675", "team": "IND", "rating": 236},
                    {"rank": 7, "player": "Mitchell Santner", "id": "502714", "team": "NZ", "rating": 230},
                    {"rank": 8, "player": "Mehidy Hasan Miraz", "id": "629063", "team": "BAN", "rating": 225},
                    {"rank": 9, "player": "Hardik Pandya", "id": "625371", "team": "IND", "rating": 218},
                    {"rank": 10, "player": "Zeeshan Maqsood", "id": "662991", "team": "OMA", "rating": 212}
                ],
                "t20i": [
                    {"rank": 1, "player": "Marcus Stoinis", "id": "325012", "team": "AUS", "rating": 231},
                    {"rank": 2, "player": "Wanindu Hasaranga", "id": "784379", "team": "SL", "rating": 222},
                    {"rank": 3, "player": "Hardik Pandya", "id": "625371", "team": "IND", "rating": 218},
                    {"rank": 4, "player": "Mohammad Nabi", "id": "25913", "team": "AFG", "rating": 212},
                    {"rank": 5, "player": "Liam Livingstone", "id": "403902", "team": "ENG", "rating": 205},
                    {"rank": 6, "player": "Sikandar Raza", "id": "299572", "team": "ZIM", "rating": 198},
                    {"rank": 7, "player": "Dipendra Singh Airee", "id": "934575", "team": "NEP", "rating": 194},
                    {"rank": 8, "player": "Romario Shepherd", "id": "677077", "team": "WI", "rating": 188},
                    {"rank": 9, "player": "Axar Patel", "id": "554691", "team": "IND", "rating": 182},
                    {"rank": 10, "player": "Aiden Markram", "id": "600498", "team": "SA", "rating": 178}
                ]
            }
        }

    def get_teams_directory(self) -> List[Dict[str, Any]]:
        """Return master list of international and domestic cricket teams with rankings."""
        return [
            {"id": "6", "name": "India", "abbr": "IND", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png", "captain": "Rohit Sharma", "coach": "Gautam Gambhir", "testRank": 2, "odiRank": 1, "t20Rank": 1, "color": "#050ceb"},
            {"id": "2", "name": "Australia", "abbr": "AUS", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/2.png", "captain": "Pat Cummins", "coach": "Andrew McDonald", "testRank": 1, "odiRank": 2, "t20Rank": 2, "color": "#005536"},
            {"id": "1", "name": "England", "abbr": "ENG", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1.png", "captain": "Ben Stokes", "coach": "Brendon McCullum", "testRank": 4, "odiRank": 6, "t20Rank": 3, "color": "#0673c1"},
            {"id": "3", "name": "South Africa", "abbr": "SA", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3.png", "captain": "Temba Bavuma", "coach": "Shukri Conrad", "testRank": 3, "odiRank": 3, "t20Rank": 5, "color": "#006633"},
            {"id": "7", "name": "Pakistan", "abbr": "PAK", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/7.png", "captain": "Shan Masood", "coach": "Jason Gillespie", "testRank": 7, "odiRank": 4, "t20Rank": 7, "color": "#006600"},
            {"id": "5", "name": "New Zealand", "abbr": "NZ", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/5.png", "captain": "Tom Latham", "coach": "Gary Stead", "testRank": 5, "odiRank": 5, "t20Rank": 6, "color": "#000000"},
            {"id": "4", "name": "West Indies", "abbr": "WI", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/4.png", "captain": "Kraigg Brathwaite", "coach": "Andre Coley", "testRank": 8, "odiRank": 9, "t20Rank": 4, "color": "#7a003c"},
            {"id": "8", "name": "Sri Lanka", "abbr": "SL", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/8.png", "captain": "Dhananjaya de Silva", "coach": "Sanath Jayasuriya", "testRank": 6, "odiRank": 7, "t20Rank": 8, "color": "#001e62"},
            {"id": "9", "name": "Afghanistan", "abbr": "AFG", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/40.png", "captain": "Hashmatullah Shahidi", "coach": "Jonathan Trott", "testRank": 10, "odiRank": 8, "t20Rank": 9, "color": "#0066cc"},
            {"id": "25", "name": "Bangladesh", "abbr": "BAN", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/25.png", "captain": "Najmul Hossain Shanto", "coach": "Phil Simmons", "testRank": 9, "odiRank": 10, "t20Rank": 10, "color": "#006633"},
            {"id": "9", "name": "Zimbabwe", "abbr": "ZIM", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/9.png", "captain": "Craig Ervine", "coach": "Justin Sammons", "testRank": 11, "odiRank": 11, "t20Rank": 12, "color": "#cc0000"},
            {"id": "29", "name": "Ireland", "abbr": "IRE", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/29.png", "captain": "Andrew Balbirnie", "coach": "Heinrich Malan", "testRank": 12, "odiRank": 12, "t20Rank": 11, "color": "#008850"}
        ]

    def get_featured_series(self) -> List[Dict[str, Any]]:
        """Return active & upcoming tournaments, leagues, and comprehensive per-series points tables."""
        return [
            {
                "id": "womens-t20-asia-cup-2026",
                "title": "Women's Twenty20 Asia Cup 2026",
                "dates": "Aug 28 - Sep 10, 2026",
                "type": "T20I Tournament",
                "status": "Ongoing",
                "teams": "8 Teams (Group A & B)",
                "matchType": "t20i",
                "keywords": ["women's twenty20 asia cup", "women asia cup", "womens asia cup", "asia cup women"],
                "standings": [
                    {"rank": 1, "team": "India Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1814.png", "p": 1, "w": 1, "l": 0, "nr": 0, "nrr": "+4.700", "pts": 2},
                    {"rank": 2, "team": "Pakistan Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1817.png", "p": 1, "w": 1, "l": 0, "nr": 0, "nrr": "+1.750", "pts": 2},
                    {"rank": 3, "team": "Thailand Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3874.png", "p": 3, "w": 1, "l": 2, "nr": 0, "nrr": "-2.050", "pts": 2},
                    {"rank": 4, "team": "Hong Kong Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1813.png", "p": 1, "w": 0, "l": 1, "nr": 0, "nrr": "-0.300", "pts": 0},
                    {"rank": 5, "team": "Sri Lanka Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1818.png", "p": 2, "w": 2, "l": 0, "nr": 0, "nrr": "+4.129", "pts": 4},
                    {"rank": 6, "team": "Bangladesh Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1812.png", "p": 1, "w": 1, "l": 0, "nr": 0, "nrr": "+3.550", "pts": 2},
                    {"rank": 7, "team": "Indonesia Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3875.png", "p": 2, "w": 0, "l": 2, "nr": 0, "nrr": "-3.650", "pts": 0},
                    {"rank": 8, "team": "United Arab Emirates Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3876.png", "p": 1, "w": 0, "l": 1, "nr": 0, "nrr": "-6.263", "pts": 0}
                ],
                "groups": [
                    {
                        "name": "Group A",
                        "teams": [
                            {"rank": 1, "team": "India Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1814.png", "p": 1, "w": 1, "l": 0, "nr": 0, "nrr": "+4.700", "pts": 2},
                            {"rank": 2, "team": "Pakistan Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1817.png", "p": 1, "w": 1, "l": 0, "nr": 0, "nrr": "+1.750", "pts": 2},
                            {"rank": 3, "team": "Thailand Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3874.png", "p": 3, "w": 1, "l": 2, "nr": 0, "nrr": "-2.050", "pts": 2},
                            {"rank": 4, "team": "Hong Kong Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1813.png", "p": 1, "w": 0, "l": 1, "nr": 0, "nrr": "-0.300", "pts": 0}
                        ]
                    },
                    {
                        "name": "Group B",
                        "teams": [
                            {"rank": 1, "team": "Sri Lanka Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1818.png", "p": 2, "w": 2, "l": 0, "nr": 0, "nrr": "+4.129", "pts": 4},
                            {"rank": 2, "team": "Bangladesh Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1812.png", "p": 1, "w": 1, "l": 0, "nr": 0, "nrr": "+3.550", "pts": 2},
                            {"rank": 3, "team": "Indonesia Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3875.png", "p": 2, "w": 0, "l": 2, "nr": 0, "nrr": "-3.650", "pts": 0},
                            {"rank": 4, "team": "United Arab Emirates Women", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3876.png", "p": 1, "w": 0, "l": 1, "nr": 0, "nrr": "-6.263", "pts": 0}
                        ]
                    }
                ],
                "fixtures": {
                    "recent": [
                        {"match": "Match 1", "team1": "Pakistan Women", "score1": "119/5 (20.0 ov)", "team2": "Hong Kong Women", "score2": "84/8 (20.0 ov)", "result": "Pakistan Women won by 35 runs", "date": "Aug 28"},
                        {"match": "Match 2", "team1": "India Women", "score1": "159/3 (20.0 ov)", "team2": "Thailand Women", "score2": "65 (18.2 ov)", "result": "India Women won by 94 runs", "date": "Aug 29"},
                        {"match": "Match 3", "team1": "Sri Lanka Women", "score1": "124/4 (20.0 ov)", "team2": "Bangladesh Women", "score2": "121/7 (20.0 ov)", "result": "Sri Lanka Women won by 3 runs", "date": "Aug 30"},
                        {"match": "Match 4", "team1": "Indonesia Women", "score1": "49 (16.4 ov)", "team2": "Sri Lanka Women", "score2": "80/0 (7.5 ov)", "result": "Sri Lanka Women won by 10 wkts", "date": "Aug 31"}
                    ],
                    "upcoming": [
                        {"match": "Match 8", "team1": "Pakistan Women", "team2": "Thailand Women", "time": "1:30 PM IST", "date": "Sep 4", "venue": "Dubai"},
                        {"match": "Match 9", "team1": "Bangladesh Women", "team2": "Indonesia Women", "time": "5:30 PM IST", "date": "Sep 4", "venue": "Dubai"},
                        {"match": "Match 10", "team1": "India Women", "team2": "Pakistan Women", "time": "5:30 PM IST", "date": "Sep 6", "venue": "Dubai"}
                    ]
                }
            },
            {
                "id": "namibia-tri-series-2026",
                "title": "Namibia T20 Tri-Series",
                "dates": "Aug 29 - Sep 6, 2026",
                "type": "T20I Tournament",
                "status": "Ongoing",
                "teams": "3 Teams",
                "matchType": "t20i",
                "keywords": ["namibia t20 tri-series", "namibia tri-series", "namibia tri series"],
                "standings": [
                    {"rank": 1, "team": "Zimbabwe", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/9.png", "p": 3, "w": 2, "l": 1, "nr": 0, "nrr": "+0.650", "pts": 4},
                    {"rank": 2, "team": "Namibia", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/28.png", "p": 3, "w": 2, "l": 1, "nr": 0, "nrr": "+0.210", "pts": 4},
                    {"rank": 3, "team": "United Arab Emirates", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/27.png", "p": 4, "w": 1, "l": 3, "nr": 0, "nrr": "-0.780", "pts": 2}
                ],
                "fixtures": {
                    "recent": [
                        {"match": "Match 1 • Windhoek", "team1": "Namibia", "score1": "178/5 (20.0 ov)", "team2": "United Arab Emirates", "score2": "142/8 (20.0 ov)", "result": "Namibia won by 36 runs", "date": "Aug 29, 2026"},
                        {"match": "Match 2 • Windhoek", "team1": "Zimbabwe", "score1": "165/6 (20.0 ov)", "team2": "United Arab Emirates", "score2": "166/5 (19.4 ov)", "result": "United Arab Emirates won by 5 wkts", "date": "Aug 30, 2026"},
                        {"match": "Match 3 • Windhoek", "team1": "Namibia", "score1": "152/7 (20.0 ov)", "team2": "Zimbabwe", "score2": "154/4 (18.3 ov)", "result": "Zimbabwe won by 6 wkts", "date": "Sep 1, 2026"},
                        {"match": "Match 4 • Windhoek", "team1": "Zimbabwe", "score1": "185/3 (20.0 ov)", "team2": "United Arab Emirates", "score2": "138/9 (20.0 ov)", "result": "Zimbabwe won by 47 runs", "date": "Sep 2, 2026"}
                    ],
                    "upcoming": [
                        {"match": "Match 6 • Windhoek", "team1": "Namibia", "team2": "United Arab Emirates", "date": "Sep 4, 2026", "time": "5:30 PM IST", "venue": "Namibia Cricket Ground, Windhoek"},
                        {"match": "Final • Windhoek", "team1": "Zimbabwe", "team2": "TBD", "date": "Sep 6, 2026", "time": "5:30 PM IST", "venue": "Namibia Cricket Ground, Windhoek"}
                    ]
                }
            },
            {
                "id": "cpl-2026",
                "title": "Caribbean Premier League (CPL) 2026",
                "dates": "Aug - Sep 2026",
                "type": "T20 Tournament",
                "status": "Ongoing",
                "teams": "6 Franchises",
                "matchType": "cpl",
                "keywords": ["cpl 2026", "caribbean premier league", "cpl t20"],
                "standings": [
                    {"rank": 1, "team": "Barbados Royals", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1183.png", "p": 6, "w": 5, "l": 1, "nr": 0, "nrr": "+1.124", "pts": 10},
                    {"rank": 2, "team": "Guyana Amazon Warriors", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1184.png", "p": 6, "w": 4, "l": 2, "nr": 0, "nrr": "+0.845", "pts": 8},
                    {"rank": 3, "team": "St Lucia Kings", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1186.png", "p": 6, "w": 4, "l": 2, "nr": 0, "nrr": "+0.312", "pts": 8},
                    {"rank": 4, "team": "Trinbago Knight Riders", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1187.png", "p": 6, "w": 3, "l": 3, "nr": 0, "nrr": "-0.118", "pts": 6},
                    {"rank": 5, "team": "Antigua & Barbuda Falcons", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1182.png", "p": 7, "w": 2, "l": 5, "nr": 0, "nrr": "-0.620", "pts": 4},
                    {"rank": 6, "team": "St Kitts and Nevis Patriots", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1185.png", "p": 7, "w": 1, "l": 6, "nr": 0, "nrr": "-1.412", "pts": 2}
                ],
                "fixtures": {
                    "recent": [
                        {"match": "Match 6 • Kensington Oval, Bridgetown", "team1": "Barbados Royals", "score1": "186/4 (20.0 ov)", "team2": "Antigua & Barbuda Falcons", "score2": "144/9 (20.0 ov)", "result": "Barbados Royals won by 42 runs", "date": "Sep 2, 2026"},
                        {"match": "Match 5 • Warner Park, Basseterre", "team1": "Guyana Amazon Warriors", "score1": "172/7 (20.0 ov)", "team2": "St Kitts and Nevis Patriots", "score2": "132 (18.2 ov)", "result": "Guyana Amazon Warriors won by 40 runs", "date": "Sep 1, 2026"},
                        {"match": "Match 4 • Daren Sammy Stadium, Gros Islet", "team1": "Trinbago Knight Riders", "score1": "165/6 (20.0 ov)", "team2": "St Lucia Kings", "score2": "168/5 (19.1 ov)", "result": "St Lucia Kings won by 5 wkts", "date": "Aug 31, 2026"}
                    ],
                    "upcoming": [
                        {"match": "Match 8 • Kensington Oval, Bridgetown", "team1": "Barbados Royals", "team2": "Trinbago Knight Riders", "date": "Sep 4, 2026", "time": "7:30 PM IST", "venue": "Kensington Oval, Barbados"},
                        {"match": "Match 9 • Providence Stadium, Guyana", "team1": "Guyana Amazon Warriors", "team2": "Antigua & Barbuda Falcons", "date": "Sep 5, 2026", "time": "7:30 PM IST", "venue": "Providence Stadium, Guyana"},
                        {"match": "Match 10 • Daren Sammy Cricket Ground", "team1": "St Lucia Kings", "team2": "Barbados Royals", "date": "Sep 6, 2026", "time": "7:30 PM IST", "venue": "Daren Sammy Cricket Ground, Gros Islet"}
                    ]
                }
            },
            {
                "id": "county-div-1",
                "title": "County Championship Division One 2026",
                "dates": "Apr - Sep 2026",
                "type": "First-Class Tournament",
                "status": "Ongoing",
                "teams": "10 Counties",
                "matchType": "county",
                "keywords": ["division one", "championship division one", "essex", "sussex", "surrey", "somerset", "hampshire", "warwickshire", "durham", "nottinghamshire", "worcestershire", "kent"],
                "standings": [
                    {"rank": 1, "team": "Surrey", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1370.png", "p": 12, "w": 7, "l": 1, "d": 4, "batPts": 34, "bowlPts": 32, "pts": 184},
                    {"rank": 2, "team": "Essex", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1360.png", "p": 12, "w": 6, "l": 2, "d": 4, "batPts": 28, "bowlPts": 30, "pts": 168},
                    {"rank": 3, "team": "Somerset", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1369.png", "p": 12, "w": 5, "l": 2, "d": 5, "batPts": 30, "bowlPts": 29, "pts": 162},
                    {"rank": 4, "team": "Sussex", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1371.png", "p": 12, "w": 5, "l": 3, "d": 4, "batPts": 26, "bowlPts": 28, "pts": 154},
                    {"rank": 5, "team": "Hampshire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1363.png", "p": 12, "w": 4, "l": 3, "d": 5, "batPts": 24, "bowlPts": 29, "pts": 146},
                    {"rank": 6, "team": "Warwickshire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1372.png", "p": 12, "w": 3, "l": 5, "d": 4, "batPts": 25, "bowlPts": 27, "pts": 122},
                    {"rank": 7, "team": "Durham", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1359.png", "p": 12, "w": 3, "l": 5, "d": 4, "batPts": 22, "bowlPts": 26, "pts": 118},
                    {"rank": 8, "team": "Nottinghamshire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1368.png", "p": 12, "w": 2, "l": 5, "d": 5, "batPts": 21, "bowlPts": 25, "pts": 112},
                    {"rank": 9, "team": "Worcestershire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1373.png", "p": 12, "w": 2, "l": 6, "d": 4, "batPts": 19, "bowlPts": 23, "pts": 104},
                    {"rank": 10, "team": "Kent", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1364.png", "p": 12, "w": 1, "l": 8, "d": 3, "batPts": 16, "bowlPts": 21, "pts": 82}
                ],
                "fixtures": {
                    "recent": [
                        {"match": "Round 11 • The Oval", "team1": "Surrey", "score1": "412 & 210/4d", "team2": "Warwickshire", "score2": "285 & 192", "result": "Surrey won by 145 runs", "date": "Aug 26, 2026"},
                        {"match": "Round 11 • Chelmsford", "team1": "Essex", "score1": "380 & 164/3", "team2": "Somerset", "score2": "244 & 298", "result": "Essex won by 7 wkts", "date": "Aug 26, 2026"},
                        {"match": "Round 11 • Hove", "team1": "Sussex", "score1": "345 & 220", "team2": "Hampshire", "score2": "290 & 212", "result": "Sussex won by 63 runs", "date": "Aug 26, 2026"}
                    ],
                    "upcoming": [
                        {"match": "Round 13 • Utilita Bowl", "team1": "Hampshire", "team2": "Surrey", "date": "Sep 9, 2026", "time": "3:30 PM IST", "venue": "Utilita Bowl, Southampton"},
                        {"match": "Round 13 • Trent Bridge", "team1": "Nottinghamshire", "team2": "Essex", "date": "Sep 9, 2026", "time": "3:30 PM IST", "venue": "Trent Bridge, Nottingham"},
                        {"match": "Round 13 • Edgbaston", "team1": "Warwickshire", "team2": "Somerset", "date": "Sep 9, 2026", "time": "3:30 PM IST", "venue": "Edgbaston, Birmingham"}
                    ]
                }
            },
            {
                "id": "county-div-2",
                "title": "County Championship Division Two 2026",
                "dates": "Apr - Sep 2026",
                "type": "First-Class Tournament",
                "status": "Ongoing",
                "teams": "8 Counties",
                "matchType": "county",
                "keywords": ["division two", "championship division two", "yorkshire", "middlesex", "leicestershire", "glamorgan", "gloucestershire", "derbyshire", "northamptonshire"],
                "standings": [
                    {"rank": 1, "team": "Yorkshire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1374.png", "p": 12, "w": 5, "l": 1, "d": 6, "batPts": 32, "bowlPts": 31, "pts": 166},
                    {"rank": 2, "team": "Middlesex", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1366.png", "p": 12, "w": 5, "l": 2, "d": 5, "batPts": 29, "bowlPts": 28, "pts": 158},
                    {"rank": 3, "team": "Leicestershire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1365.png", "p": 12, "w": 4, "l": 2, "d": 6, "batPts": 27, "bowlPts": 26, "pts": 148},
                    {"rank": 4, "team": "Glamorgan", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1361.png", "p": 12, "w": 3, "l": 2, "d": 7, "batPts": 24, "bowlPts": 25, "pts": 136},
                    {"rank": 5, "team": "Gloucestershire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1362.png", "p": 12, "w": 3, "l": 3, "d": 6, "batPts": 22, "bowlPts": 24, "pts": 130},
                    {"rank": 6, "team": "Derbyshire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1358.png", "p": 12, "w": 2, "l": 4, "d": 6, "batPts": 20, "bowlPts": 22, "pts": 116},
                    {"rank": 7, "team": "Northamptonshire", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1367.png", "p": 12, "w": 2, "l": 5, "d": 5, "batPts": 18, "bowlPts": 21, "pts": 110}
                ],
                "fixtures": {
                    "recent": [
                        {"match": "Round 11 • Headingley", "team1": "Yorkshire", "score1": "390 & 240/5d", "team2": "Derbyshire", "score2": "220 & 205", "result": "Yorkshire won by 205 runs", "date": "Aug 26, 2026"},
                        {"match": "Round 11 • Grace Road", "team1": "Leicestershire", "score1": "310 & 260/4", "team2": "Glamorgan", "score2": "280 & 288", "result": "Leicestershire won by 6 wkts", "date": "Aug 26, 2026"}
                    ],
                    "upcoming": [
                        {"match": "Round 13 • Lord's", "team1": "Middlesex", "team2": "Yorkshire", "date": "Sep 9, 2026", "time": "3:30 PM IST", "venue": "Lord's, London"},
                        {"match": "Round 13 • Bristol", "team1": "Gloucestershire", "team2": "Northamptonshire", "date": "Sep 9, 2026", "time": "3:30 PM IST", "venue": "Seat Unique Stadium, Bristol"}
                    ]
                }
            },
            {
                "id": "duleep-trophy-2026",
                "title": "Duleep Trophy 2026",
                "dates": "Sep 2026",
                "type": "First-Class Tournament",
                "status": "Ongoing",
                "teams": "4 Teams",
                "matchType": "duleep",
                "keywords": ["duleep", "india a", "india b", "india c", "india d", "south zone", "north zone", "central zone", "east zone", "west zone"],
                "standings": [
                    {"rank": 1, "team": "India C", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png", "p": 2, "w": 2, "l": 0, "d": 0, "nrr": "-", "pts": 12},
                    {"rank": 2, "team": "India B", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png", "p": 2, "w": 1, "l": 1, "d": 0, "nrr": "-", "pts": 6},
                    {"rank": 3, "team": "India A", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png", "p": 2, "w": 1, "l": 1, "d": 0, "nrr": "-", "pts": 6},
                    {"rank": 4, "team": "India D", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png", "p": 2, "w": 0, "l": 2, "d": 0, "nrr": "-", "pts": 0}
                ],
                "fixtures": {
                    "recent": [
                        {"match": "Round 1 • RDT Stadium, Anantapur", "team1": "India C", "score1": "350 & 180/3", "team2": "India D", "score2": "220 & 280", "result": "India C won by 7 wkts", "date": "Aug 30, 2026"},
                        {"match": "Round 1 • ACA-VDCA Stadium, Visakhapatnam", "team1": "India B", "score1": "321 & 195", "team2": "India A", "score2": "231 & 208", "result": "India B won by 77 runs", "date": "Aug 30, 2026"}
                    ],
                    "upcoming": [
                        {"match": "Round 2 • M. Chinnaswamy Stadium, Bengaluru", "team1": "India A", "team2": "India C", "date": "Sep 8, 2026", "time": "9:30 AM IST", "venue": "M. Chinnaswamy Stadium, Bengaluru"},
                        {"match": "Round 2 • RDT Stadium, Anantapur", "team1": "India B", "team2": "India D", "date": "Sep 8, 2026", "time": "9:30 AM IST", "venue": "RDT Stadium, Anantapur"}
                    ]
                }
            },
            {
                "id": "wtc-2025",
                "title": "ICC World Test Championship 2023-2025",
                "dates": "Jun 2023 - Jun 2025",
                "type": "Test Championship",
                "status": "Ongoing",
                "teams": "9 Nations",
                "matchType": "wtc",
                "keywords": ["wtc", "world test championship", "icc wtc"],
                "standings": [
                    {"rank": 1, "team": "India", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/6.png", "pct": "68.52", "p": 14, "w": 9, "l": 4, "d": 1, "pts": 118},
                    {"rank": 2, "team": "Australia", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/2.png", "pct": "62.50", "p": 12, "w": 8, "l": 3, "d": 1, "pts": 90},
                    {"rank": 3, "team": "South Africa", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/3.png", "pct": "54.17", "p": 8, "w": 4, "l": 3, "d": 1, "pts": 52},
                    {"rank": 4, "team": "New Zealand", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/5.png", "pct": "50.00", "p": 8, "w": 4, "l": 4, "d": 0, "pts": 48},
                    {"rank": 5, "team": "Sri Lanka", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/8.png", "pct": "50.00", "p": 6, "w": 3, "l": 3, "d": 0, "pts": 36},
                    {"rank": 6, "team": "England", "logo": "https://a.espncdn.com/i/teamlogos/cricket/500/1.png", "pct": "45.00", "p": 19, "w": 9, "l": 9, "d": 1, "pts": 93}
                ],
                "fixtures": {
                    "recent": [
                        {"match": "5th Test • Dharamshala", "team1": "England", "score1": "218 & 195", "team2": "India", "score2": "477", "result": "India won by an innings and 64 runs", "date": "Mar 2024"},
                        {"match": "2nd Test • Brisbane", "team1": "West Indies", "score1": "311 & 193", "team2": "Australia", "score2": "289/9d & 207", "result": "West Indies won by 8 runs", "date": "Jan 2024"}
                    ],
                    "upcoming": [
                        {"match": "Border-Gavaskar Trophy 1st Test • Perth", "team1": "Australia", "team2": "India", "date": "Nov 22, 2024", "time": "7:50 AM IST", "venue": "Optus Stadium, Perth"},
                        {"match": "WTC Final 2025 • Lord's", "team1": "TBD (Top 1)", "team2": "TBD (Top 2)", "date": "Jun 11, 2025", "time": "3:30 PM IST", "venue": "Lord's Cricket Ground, London"}
                    ]
                }
            },
            {
                "id": "ipl-2025",
                "title": "Indian Premier League 2025",
                "dates": "March - May 2025",
                "type": "T20 League",
                "status": "Upcoming",
                "teams": "10 Franchises",
                "defendingChamp": "Kolkata Knight Riders"
            }
        ]

espn_service = ESPNClient()
