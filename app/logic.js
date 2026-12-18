// All state is scoped to this editor. The predictor sees completed English words only.
const Typing = (() => {
  const valid = /^[\p{L}][\p{L}\p{M}'’-]{0,44}$/u;
  const lower = w => w.toLowerCase().replaceAll('’', "'");
  const letters = /[\p{L}\p{M}'’-]/u;

  function context(value, start, end) {
    if (start !== end || letters.test(value.charAt(start))) return null;
    const left = value.slice(Math.max(0, start - 900), start);
    if (/[^\s]*[@:/\\\d][^\s]*$/.test(left)) return null;
    const part = left.match(/[\p{L}\p{M}'’-]+$/u)?.[0] || '';
    if (part && !valid.test(part)) return null;
    const before = left.slice(0, left.length - part.length);
    const sentence = before.split(/[\n.!?]/).pop().trim();
    const words = lower(sentence).match(/[a-z]+(?:'[a-z]+)?/g) || [];
    return {part, key: words.join(' '), last: words.at(-1) || '', start,
            capital: /^[A-Z]/.test(part) || !sentence, before};
  }

  // Signed feedback accumulates subthreshold voltage. Each firing strengthens a pair.
  // A recently ignored suggestion can lose charge. Nothing here alters the shared model.
  function feedback(state, previous, word, amount) {
    if (!state.learning || !valid.test(word) || word.length < 2 || !previous || previous.length>45) return;
    const key = lower(word);
    const at = state.memory.findIndex(row => row.prev === previous && lower(row.word) === key);
    if (at < 0 && amount <= 0) return;
    const row = at < 0 ? {word, prev:previous, v:0, fires:0} : state.memory.splice(at,1)[0];
    row.v = .85*row.v + amount;
    if (Math.abs(row.v) >= 1) {
      row.fires = Math.max(0, Math.min(8, row.fires + Math.sign(row.v)));
      row.v = 0;
    }
    if (row.fires || row.v>0) state.memory.unshift(row);
    if (state.memory.length>1500) state.memory.length=1500;
  }

  function rank(ctx, state, predictions, vocab) {
    if (!ctx || !state.suggest) return [];
    const prefix = lower(ctx.part), scores = new Map();
    function offer(word, score) {
      const w=lower(word);
      if (!w.startsWith(prefix) || w === prefix || (!prefix && !ctx.last)) return;
      if (scores.has(w) && scores.get(w).score >= score) return;
      scores.set(w,{word,score});
    }
    predictions.forEach((word,i) => offer(word, 40 - 6*Math.log1p(i)));
    if (prefix) {
      let count=0;
      for (const w of vocab) if (w.length>=3 && w.startsWith(prefix) && w!==prefix) {
        offer(w, 1-count*.05);
        if (++count === 5) break;
      }
      state.custom.forEach((word,i)=>offer(word, 47 + 1/(1+i)));
    }
    if (state.learning) {
      for (const row of state.memory) {
        if (row.prev===ctx.last) offer(row.word, row.fires ? 48 + row.fires + row.v : 30 + row.v);
        else if (prefix && row.fires) offer(row.word, 21 + row.fires);
      }
    }
    return [...scores.values()].sort((a,b)=>b.score-a.score).slice(0,3).map(({word}) => {
      if (ctx.part.length>1 && ctx.part === ctx.part.toUpperCase()) return word.toUpperCase();
      if (ctx.capital || word==='i') return word[0].toUpperCase()+word.slice(1);
      return word;
    });
  }
  function insertion(value,ctx,word) {
    const right=value.slice(ctx.start);
    const space=right && /^[\s.,!?;:)\]}]/.test(right) ? '' : ' ';
    return {from:ctx.start-ctx.part.length, to:ctx.start, text:word+space};
  }
  return {context,feedback,rank,insertion,valid,lower};
})();
if (typeof module !== 'undefined') module.exports=Typing;
