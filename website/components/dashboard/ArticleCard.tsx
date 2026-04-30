'use client';

import { useState } from 'react';
import { Article } from '@/lib/supabase';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ExternalLink, Sparkles } from 'lucide-react';

const DEFAULT_NEWS_IMAGE = '/news_default.jpg';

// ─────────────────────────────────────────────────────────────────────────────
// TF-IDF extractive summarizer — used as instant fallback when AI isn't ready.
// Picks the most informationally-dense sentence from the description.
// ─────────────────────────────────────────────────────────────────────────────

const STOP_WORDS = new Set([
  'في','من','على','إلى','عن','مع','هذا','هذه','ذلك','التي','الذي','الذين',
  'كان','أن','لأن','لا','ما','و','أو','عند','بعد','قبل','حيث','كما','إذ',
  'حتى','ثم','لكن','بين','خلال','إن','أي','كل','بما','قد','فإن','منذ',
  'وقد','أيضا','لقد','هو','هي','هم','نحن','له','لها','بها','منها','فيها',
  'le','la','les','de','du','des','un','une','et','en','au','aux','à','par',
  'pour','sur','que','qui','il','elle','ils','elles','se','sa','son','ses',
  'nous','vous','ces','ce','cette','mais','est','sont','avec','dans','pas',
  'the','a','an','in','of','to','and','or','for','on','at','is','are',
  'was','were','it','that','this','has','have','had','by','with','from',
  'be','as','not','but','his','her','its','they','we','he','she','said',
]);

function clean(text: string): string {
  return text
    .replace(/\[…\]/g, '').replace(/\[&#8230;]/g, '')
    .replace(/&#\d+;/g, '').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

function tokenize(s: string): string[] {
  return s
    .split(/[\s،,.:;!?؟"'()[\]{}«»\-–]+/)
    .map(w => w.toLowerCase().replace(/[^\u0600-\u06FFa-zà-ö0-9]/g, ''))
    .filter(w => w.length > 2 && !STOP_WORDS.has(w));
}

function extractiveSummarize(raw: string, maxWords = 20): string {
  const text = clean(raw);
  if (!text) return '';

  const sentences = text
    .split(/(?<=[.!?؟])\s+/)
    .map(s => s.trim())
    .filter(s => s.split(/\s+/).length >= 4);

  if (sentences.length <= 1) return truncate(text, maxWords);

  const freq: Record<string, number> = {};
  for (const s of sentences)
    for (const w of tokenize(s))
      freq[w] = (freq[w] ?? 0) + 1;

  const scores = sentences.map(s => {
    const words = tokenize(s);
    return words.length
      ? words.reduce((sum, w) => sum + (freq[w] ?? 0), 0) / words.length
      : 0;
  });

  const best = sentences[scores.indexOf(Math.max(...scores))] ?? text;
  return truncate(best, maxWords);
}

function truncate(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  return words.length <= maxWords ? text : words.slice(0, maxWords).join(' ') + '…';
}

// ─────────────────────────────────────────────────────────────────────────────

interface ArticleCardProps {
  article: Article;
  categoryName?: string;
  cardIndex?: number;
  aiSummary?: string; // pre-computed by dashboard's batch call
}

export function ArticleCard({ article, categoryName, aiSummary }: ArticleCardProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const imageSrc = article.image_url || DEFAULT_NEWS_IMAGE;

  const publishedDate = article.published_at
    ? new Date(article.published_at).toLocaleDateString('en-US', {
        year: 'numeric', month: 'short', day: 'numeric',
      })
    : 'No date';

  // Show AI summary when available, otherwise TF-IDF local extraction
  const summary     = aiSummary ?? extractiveSummarize(article.description ?? '');
  const isAI        = Boolean(aiSummary);

  return (
    <>
      {/* ── Card ── */}
      <Card
        className="hover:shadow-xl transition-shadow overflow-hidden cursor-pointer group flex flex-col"
        onClick={() => setDialogOpen(true)}
      >
        <div className="aspect-video bg-muted overflow-hidden">
          <img
            src={imageSrc}
            alt={article.title || 'News image'}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        </div>

        <div className="p-4 flex flex-col flex-1">
          <h3 className="font-semibold text-foreground line-clamp-2 mb-2 text-sm leading-snug">
            {article.title}
          </h3>

          {summary && (
            <div className="flex items-start gap-1.5 mb-3">
              <Sparkles
                className={`size-3 mt-0.5 shrink-0 ${
                  isAI ? 'text-violet-500' : 'text-muted-foreground/50'
                }`}
              />
              <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                {summary}
              </p>
            </div>
          )}

          <div className="mt-auto flex items-center justify-between">
            {categoryName && (
              <Badge variant="secondary" className="text-xs">{categoryName}</Badge>
            )}
            <span className="text-xs text-muted-foreground">{publishedDate}</span>
          </div>

          {article.author && (
            <p className="text-xs text-muted-foreground mt-1 truncate">By {article.author}</p>
          )}
        </div>
      </Card>

      {/* ── Detail Dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          className="max-w-2xl max-h-[90vh] overflow-y-auto"
          aria-describedby="article-desc"
        >
          <DialogHeader>
            <DialogTitle className="text-xl leading-snug">{article.title}</DialogTitle>
          </DialogHeader>

          <div className="aspect-video bg-muted overflow-hidden rounded-md">
            <img
              src={imageSrc}
              alt={article.title || 'News image'}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            {categoryName && <Badge variant="secondary">{categoryName}</Badge>}
            {article.author && <span>By {article.author}</span>}
            <span>{publishedDate}</span>
          </div>

          {summary && (
            <div className="rounded-md bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 p-3">
              <div className="flex items-center gap-1.5 mb-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                <Sparkles className="size-3" />
                {isAI ? 'AI Summary' : 'Key Insight'}
              </div>
              <p id="article-desc" className="text-sm text-violet-900 dark:text-violet-100">
                {summary}
              </p>
            </div>
          )}

          {article.description && (
            <div>
              <h4 className="text-sm font-semibold mb-1 text-foreground">Full Description</h4>
              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {article.description}
              </p>
            </div>
          )}

          {article.content && article.content !== article.description && (
            <div>
              <h4 className="text-sm font-semibold mb-1 text-foreground">Article Content</h4>
              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                {article.content}
              </p>
            </div>
          )}

          {article.source_url && (
            <Button asChild className="w-full mt-2">
              <a href={article.source_url} target="_blank" rel="noopener noreferrer">
                Read full article on source
                <ExternalLink className="size-4 ml-2" aria-hidden="true" />
              </a>
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
