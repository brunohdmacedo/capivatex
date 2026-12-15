import { Check, MessageSquare, PencilLine, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { locateItem, type ReviewItem } from 'capivatex-core';
import { useApp, useT } from '../context';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

const FIELD =
  'w-full min-w-0 rounded-md border border-border bg-background px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-primary/40';

const lineOf = (content: string, pos: number): number => content.slice(0, pos).split('\n').length;

function Composer() {
  const t = useT();
  const draft = useApp((s) => s.review.draft)!;
  const submit = useApp((s) => s.reviewSubmit);
  const cancel = useApp((s) => s.reviewCancelDraft);
  const [text, setText] = useState('');
  const [replacement, setReplacement] = useState(draft.quote);
  const suggestion = draft.kind === 'suggestion';
  return (
    <form
      className="space-y-2 rounded-md border border-primary/50 p-3"
      data-testid="review-composer"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(text, replacement);
      }}
    >
      <p className="truncate font-mono text-xs text-muted-foreground">
        {draft.path}: “{draft.quote}”
      </p>
      {suggestion && (
        <textarea
          className={`${FIELD} font-mono`}
          rows={3}
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          aria-label={t('reviewReplacement')}
          data-testid="review-replacement"
        />
      )}
      <textarea
        className={FIELD}
        rows={2}
        autoFocus
        placeholder={suggestion ? t('reviewWhy') : t('reviewComment')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        data-testid="review-text"
      />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" data-testid="review-submit">
          {suggestion ? t('reviewSuggest') : t('reviewCommentAction')}
        </Button>
        <Button type="button" size="sm" onClick={cancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}

function Item({ item }: { item: ReviewItem }) {
  const t = useT();
  const docs = useApp((s) => s.docs);
  const accept = useApp((s) => s.reviewAccept);
  const setStatus = useApp((s) => s.reviewSetStatus);
  const remove = useApp((s) => s.reviewDelete);
  const reply = useApp((s) => s.reviewReply);
  const jumpTo = useApp((s) => s.jumpTo);
  const [answer, setAnswer] = useState('');
  const open = item.status === 'open';
  const content = docs[item.path]?.content;
  const where = content === undefined ? null : locateItem(content, item);
  const go = () => void jumpTo(item.path, where ? lineOf(content!, where.from) : 1);
  return (
    <li
      className={`space-y-1 rounded-md border p-2 text-sm ${open ? 'border-border' : 'border-border opacity-60'}`}
      data-testid="review-item"
    >
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        {item.kind === 'suggestion' ? (
          <PencilLine className="size-3" />
        ) : (
          <MessageSquare className="size-3" />
        )}
        <button className="truncate font-mono hover:underline" onClick={go}>
          {item.path}
        </button>
        <span>· {item.author}</span>
        {!open && <span className="ml-auto uppercase">{t(`review_${item.status}`)}</span>}
        {content !== undefined && !where && open && (
          <span className="ml-auto text-warning">{t('reviewLost')}</span>
        )}
      </div>
      <p className="truncate font-mono text-xs">“{item.quote}”</p>
      {item.kind === 'suggestion' && (
        <p className="truncate font-mono text-xs text-primary">→ “{item.replacement}”</p>
      )}
      {item.text && <p>{item.text}</p>}
      {item.replies.map((r, i) => (
        <p key={i} className="border-l-2 border-border pl-2 text-xs">
          <strong>{r.author}:</strong> {r.text}
        </p>
      ))}
      {open && (
        <div className="flex flex-wrap items-center gap-1">
          <input
            className={`${FIELD} h-7 flex-1`}
            placeholder={t('reviewReplyPlaceholder')}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && answer.trim()) {
                void reply(item.id, answer);
                setAnswer('');
              }
            }}
          />
          {item.kind === 'suggestion' ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void accept(item.id)}
                data-testid="review-accept"
              >
                <Check /> {t('reviewAccept')}
              </Button>
              <Button size="sm" onClick={() => void setStatus(item.id, 'rejected')}>
                <X /> {t('reviewReject')}
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void setStatus(item.id, 'resolved')}
              data-testid="review-resolve"
            >
              <Check /> {t('reviewResolve')}
            </Button>
          )}
        </div>
      )}
      {!open && (
        <div className="flex gap-1">
          <Button size="sm" onClick={() => void setStatus(item.id, 'open')}>
            {t('reviewReopen')}
          </Button>
          <Button size="sm" onClick={() => void remove(item.id)} aria-label={t('delete')}>
            <Trash2 />
          </Button>
        </div>
      )}
    </li>
  );
}

export function ReviewDialog() {
  const t = useT();
  const review = useApp((s) => s.review);
  const setOpen = useApp((s) => s.reviewSetOpen);
  const [showClosed, setShowClosed] = useState(false);
  const items = review.items.filter((i) => showClosed || i.status === 'open');
  return (
    <Dialog
      open={review.open}
      onClose={() => setOpen(false)}
      title={t('review')}
      className="max-w-2xl"
      testId="review-dialog"
    >
      <div className="space-y-3">
        {review.draft && (
          <Composer key={`${review.draft.path}:${review.draft.from}:${review.draft.kind}`} />
        )}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={showClosed}
            onChange={(e) => setShowClosed(e.target.checked)}
          />
          {t('reviewShowClosed')}
        </label>
        <ul className="max-h-96 space-y-2 overflow-auto" data-testid="review-list">
          {items.length === 0 && (
            <li className="text-sm text-muted-foreground">{t('reviewEmpty')}</li>
          )}
          {items.map((i) => (
            <Item key={i.id} item={i} />
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
