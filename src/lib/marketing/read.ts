import "server-only";
import type { Platform } from "./schema";

/**
 * Reads public counts from YouTube and Instagram. Free of charge, read only: nothing here can post,
 * and no viewer, follower or comment text is asked for. Addresses are fixed; keys travel in headers.
 */
export type Post = { id: string; title: string; url: string; at: string; kind: string; views: number | null; likes: number | null; comments: number | null; reach: number | null; saves: number | null; shares: number | null };
/** `source` says how it was read: totals from different sources don't compare. */
export type Totals = { source: "feed" | "api"; followers: number | null; posts: number | null; views: number | null; likes: number | null; comments: number | null };
export type Reading = { totals: Totals; posts: Post[] };
export class ReadProblem extends Error {}

const YT = "https://www.googleapis.com/youtube/v3";
const IG = "https://graph.instagram.com";
const IG_V = `${IG}/v27.0`;
const num = (v: unknown): number | null => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
/** Null when nothing was measured, so "not known" never turns into zero. */
const sum = (l: (number | null)[]) => (l.some((v) => v != null) ? l.reduce<number>((s, v) => s + (v ?? 0), 0) : null);
const noExtras = { reach: null, saves: null, shares: null };

async function get(url: string, headers: Record<string, string>, name: string): Promise<Response> {
  try {
    return await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new ReadProblem(`${name} didn't answer.`);
  }
}

type YtList<T> = { items?: T[]; nextPageToken?: string };
async function yt<T>(path: string, key: string): Promise<YtList<T>> {
  const res = await get(`${YT}/${path}`, { "X-goog-api-key": key }, "YouTube");
  if (res.ok) return (await res.json()) as YtList<T>;
  const reason = ((await res.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null)?.error?.errors?.[0]?.reason ?? "";
  throw new ReadProblem(/quota|rateLimit/i.test(reason) ? "YouTube's free daily allowance is used up. It starts again tomorrow." : res.status === 400 || res.status === 403 ? "YouTube refused the key." : `YouTube answered with an error (${res.status}).`);
}

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
const plain = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ENTITY[e]);

/** YouTube's public feed: the newest 15 videos with their views and likes, no key needed. */
export function parseFeed(xml: string): Post[] {
  if (!/<feed[\s>]/.test(xml)) throw new ReadProblem("YouTube's public feed had an unexpected shape.");
  return xml.split("<entry>").slice(1).map((e) => {
    const id = /<yt:videoId>([\w-]{5,20})<\/yt:videoId>/.exec(e)?.[1];
    const title = /<title>([\s\S]*?)<\/title>/.exec(e)?.[1];
    const at = /<published>([^<]+)<\/published>/.exec(e)?.[1];
    if (!id || title === undefined || !at) throw new ReadProblem("YouTube's public feed had an unexpected shape.");
    return { id, title: plain(title).slice(0, 300), at, url: `https://www.youtube.com/watch?v=${id}`, kind: "Video", views: num(/<media:statistics views="(\d+)"/.exec(e)?.[1]), likes: num(/<media:starRating count="(\d+)"/.exec(e)?.[1]), comments: null, ...noExtras };
  });
}

async function youtubeFeed(channelId: string): Promise<Reading> {
  const res = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, {}, "YouTube");
  if (!res.ok) throw new ReadProblem(`YouTube's public feed answered with an error (${res.status}).`);
  const posts = parseFeed(await res.text());
  // The feed stops at 15 videos, so a count of videos or a channel total can't be claimed from it.
  return { posts, totals: { source: "feed", followers: null, posts: null, views: sum(posts.map((p) => p.views)), likes: sum(posts.map((p) => p.likes)), comments: null } };
}

type YtChannel = { id: string; statistics?: Record<string, string | boolean>; contentDetails?: { relatedPlaylists?: { uploads?: string } } };
type YtVideo = { id: string; snippet?: { title?: string; publishedAt?: string }; statistics?: Record<string, string> };
const MAX_PAGES = 30;

async function youtubeApi(channelId: string, key: string): Promise<Reading> {
  const c = (await yt<YtChannel>(`channels?part=statistics,contentDetails&id=${channelId}`, key)).items?.[0];
  if (!c) throw new ReadProblem("YouTube doesn't know this channel.");
  const uploads = c.contentDetails?.relatedPlaylists?.uploads;
  const ids: string[] = [];
  let next: string | undefined;
  if (uploads && num(c.statistics?.videoCount))
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await yt<{ contentDetails?: { videoId?: string } }>(`playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(uploads)}${next ? `&pageToken=${encodeURIComponent(next)}` : ""}`, key);
      ids.push(...(page.items ?? []).flatMap((x) => x.contentDetails?.videoId ?? []));
      next = page.nextPageToken;
      if (!next) break;
    }
  const chunks = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(i * 50, i * 50 + 50));
  const videos = (await Promise.all(chunks.map((l) => yt<YtVideo>(`videos?part=snippet,statistics&maxResults=50&id=${l.join(",")}`, key)))).flatMap((r) => r.items ?? []);
  const posts = videos.map((v): Post => ({ id: v.id, title: (v.snippet?.title ?? "Untitled").slice(0, 300), at: v.snippet?.publishedAt ?? "", url: `https://www.youtube.com/watch?v=${v.id}`, kind: "Video", views: num(v.statistics?.viewCount), likes: num(v.statistics?.likeCount), comments: num(v.statistics?.commentCount), ...noExtras }));
  return {
    posts,
    totals: { source: "api", followers: c.statistics?.hiddenSubscriberCount ? null : num(c.statistics?.subscriberCount), posts: num(c.statistics?.videoCount), views: num(c.statistics?.viewCount), likes: sum(posts.map((p) => p.likes)), comments: sum(posts.map((p) => p.comments)) },
  };
}

async function ig<T>(path: string, token: string): Promise<T> {
  const res = await get(`${IG_V}/${path}`, { Authorization: `Bearer ${token}` }, "Instagram");
  if (res.ok) return (await res.json()) as T;
  const code = ((await res.json().catch(() => null)) as { error?: { code?: number } } | null)?.error?.code;
  throw new ReadProblem(code === 190 ? "Instagram doesn't accept the key. Make a new one." : code === 4 || code === 17 ? "Instagram asked us to slow down. It is tried again later." : `Instagram answered with an error (${code ?? res.status}).`);
}

type IgMedia = { id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string; like_count?: number; comments_count?: number };
const IG_KIND: Record<string, string> = { REELS: "Reel", STORY: "Story", CAROUSEL_ALBUM: "Carousel", VIDEO: "Video", IMAGE: "Picture" };
const INSIGHTS = 25;

async function instagram(token: string): Promise<Reading> {
  const me = await ig<{ followers_count?: number; media_count?: number }>("me?fields=followers_count,media_count", token);
  const media = (await ig<{ data?: IgMedia[] }>("me/media?fields=id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count&limit=50", token)).data ?? [];
  const posts = await Promise.all(
    media.map(async (m, i): Promise<Post> => {
      // Some items have no insights (too new, or an older kind); those numbers stay unknown.
      const r = i < INSIGHTS ? await ig<{ data?: { name: string; values?: { value?: number }[] }[] }>(`${encodeURIComponent(m.id)}/insights?metric=views,reach,saved,shares`, token).catch(() => null) : null;
      const metric = (n: string) => num(r?.data?.find((x) => x.name === n)?.values?.[0]?.value);
      return { id: m.id, title: (m.caption ?? "").split("\n")[0].slice(0, 200) || "No caption", at: m.timestamp ?? "", url: m.permalink?.startsWith("https://www.instagram.com/") ? m.permalink : "", kind: IG_KIND[m.media_product_type ?? ""] ?? IG_KIND[m.media_type ?? ""] ?? "Post", views: metric("views"), likes: num(m.like_count), comments: num(m.comments_count), reach: metric("reach"), saves: metric("saved"), shares: metric("shares") };
    }),
  );
  return { posts, totals: { source: "api", followers: num(me.followers_count), posts: num(me.media_count), views: sum(posts.map((p) => p.views)), likes: sum(posts.map((p) => p.likes)), comments: sum(posts.map((p) => p.comments)) } };
}

/** Null when this channel can't be read yet: Instagram has no numbers without a key. */
export async function readChannel(platform: Platform, channelId: string, key: string | null): Promise<Reading | null> {
  if (platform === "instagram") return key ? instagram(key) : null;
  if (!channelId) return null;
  return key ? youtubeApi(channelId, key) : youtubeFeed(channelId);
}

/** The lasting id behind a YouTube handle, from the channel's public page. */
export async function findChannelId(handle: string): Promise<string | null> {
  const res = await get(`https://www.youtube.com/${encodeURI(handle)}`, { "Accept-Language": "en" }, "YouTube");
  if (!res.ok) return null;
  return /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/.exec(await res.text())?.[1] ?? null;
}

/** Throws a ReadProblem when YouTube refuses the key. */
export const tryYoutubeKey = (key: string) => yt("videoCategories?part=snippet&regionCode=IN", key);
export const instagramName = async (token: string) => ((await ig<{ username?: string }>("me?fields=username", token)).username ?? "").toLowerCase();

/** An Instagram key lasts 60 days; renewing gives a fresh 60. Null when Instagram says no. */
export async function renewInstagram(token: string): Promise<string | null> {
  const res = await get(`${IG}/refresh_access_token?grant_type=ig_refresh_token`, { Authorization: `Bearer ${token}` }, "Instagram").catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json().catch(() => null)) as { access_token?: string } | null)?.access_token ?? null;
}
