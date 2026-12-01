//! Song lyrics from LRCLIB (https://lrclib.net), a free, community-run lyrics database.
//! Spotify doesn't offer lyrics to other apps. Fetched here (not in the page) so requests
//! carry an identifying User-Agent, as LRCLIB asks.

use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

static HTTP: OnceLock<reqwest::Client> = OnceLock::new();

#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Lyrics {
    #[serde(default)]
    synced_lyrics: Option<String>,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    instrumental: bool,
}

/// Lyrics for a song, or None if LRCLIB doesn't have them.
#[tauri::command]
pub async fn lyrics_get(title: String, artist: String, album: String, duration_s: u32) -> Result<Option<Lyrics>, String> {
    let http = HTTP.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(concat!("XSTIFY/", env!("CARGO_PKG_VERSION"), " (https://github.com/rxst0/XSTIFY)"))
            .build()
            .unwrap_or_default()
    });
    let mut q = vec![("track_name", title), ("artist_name", artist)];
    if !album.is_empty() {
        q.push(("album_name", album));
    }
    if duration_s > 0 {
        q.push(("duration", duration_s.to_string()));
    }
    let url = tauri::Url::parse_with_params("https://lrclib.net/api/get", &q).map_err(|e| e.to_string())?;
    let res = http
        .get(url)
        .send()
        .await
        .map_err(|_| "Can't reach the lyrics service.".to_string())?;
    match res.status().as_u16() {
        s if (200..300).contains(&s) => res.json::<Lyrics>().await.map(Some).map_err(|e| e.to_string()),
        404 => search(http, &q[0].1, &q[1].1).await,
        s => Err(format!("Lyrics service error {s}")),
    }
}

/// Fallback when there's no exact match: search with a cleaned-up title
/// (Spotify titles often carry extras like "(feat. X)" or "- Remastered 2011").
async fn search(http: &reqwest::Client, title: &str, artist: &str) -> Result<Option<Lyrics>, String> {
    let clean = title.split(" - ").next().unwrap_or(title);
    let clean = clean.split(" (feat").next().unwrap_or(clean).split(" [feat").next().unwrap_or(clean).trim();
    let first_artist = artist.split(',').next().unwrap_or(artist).trim();
    let url = tauri::Url::parse_with_params(
        "https://lrclib.net/api/search",
        &[("track_name", clean), ("artist_name", first_artist)],
    )
    .map_err(|e| e.to_string())?;
    let res = http.get(url).send().await.map_err(|_| "Can't reach the lyrics service.".to_string())?;
    if !res.status().is_success() {
        return Ok(None);
    }
    let found: Vec<Lyrics> = res.json().await.unwrap_or_default();
    // Prefer a result with time-synced lyrics.
    let best = found
        .iter()
        .position(|l| l.synced_lyrics.is_some())
        .or_else(|| found.iter().position(|l| l.plain_lyrics.is_some()));
    Ok(best.map(|i| found.into_iter().nth(i).unwrap_or_default()))
}
