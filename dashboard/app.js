// Token Radar dashboard. It reads window.RADAR, the dataset main.ts writes
// beside dashboard/, and renders the ranked board, a filterable table and a
// per-protocol detail drawer carrying the model's own inputs and the
// protocol's farm plan. Nothing here touches the network: every byte on the
// page is already inside data.js. The model sandbox re-runs the same
// implied-value function with different constants; the board itself always
// uses the constants board.json was built with, and Reset restores them.
(function () {
  'use strict';

  const RADAR = window.RADAR;
  if (!RADAR) return;
  const app = document.getElementById('board');
  const PAGE_SIZE = 20;
  const state = {
    query: '', category: 'all', chain: 'all', floorTvl: 0, view: 'pre-token',
    sortKey: 'implied', sortDir: -1, picked: null, pageNo: 1,
    baseMult: RADAR.model.base_multiple, growthWeight: RADAR.model.growth_weight, trial: false
  };

  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function ageLabel(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function mult4(n) { return (Math.round(n * 10000) / 10000).toFixed(4); }

  // The model in one function: TVL x base, times a growth multiplier from the
  // 7-day change, times a maturity multiplier from age with no token, times a
  // small breadth multiplier for extra chains. The page recomputes a row from
  // the snapshot figures and checks the number board.json carries.
  function scoreRow(row, model) {
    const m = model || RADAR.model;
    const change = row.change_7d ?? 0;
    const growth = Math.min(m.growth_cap, Math.max(m.growth_floor, change));
    const growthMult = 1 + (growth / 100) * m.growth_weight;
    const age = row.age_days ?? m.unknown_age_days;
    const maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    const extra = Math.min(Math.max((row.chains || []).length - 1, 0), m.breadth_max_extra_chains);
    const breadth = 1 + extra * m.breadth_per_chain;
    return Math.max(1, Math.round(row.tvl_usd * m.base_multiple * growthMult * maturity * breadth));
  }
  function trialModel() {
    const m = {};
    for (const k in RADAR.model) m[k] = RADAR.model[k];
    m.base_multiple = state.baseMult;
    m.growth_weight = state.growthWeight;
    return m;
  }
  function shownValue(row) {
    return state.trial ? scoreRow(row, trialModel()) : row.implied_value_usd;
  }

  function h(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const key of Object.keys(attrs)) {
        const value = attrs[key];
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'html') node.innerHTML = value;
        else if (key.slice(0, 2) === 'on') node.addEventListener(key.slice(2), value);
        else if (value !== null && value !== undefined) node.setAttribute(key, value);
      }
    }
    for (const kid of kids) {
      if (kid === null || kid === undefined) continue;
      if (Array.isArray(kid)) {
        for (const c of kid) if (c) node.appendChild(c);
      } else if (typeof kid === 'string') node.appendChild(document.createTextNode(kid));
      else node.appendChild(kid);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json:
  // category, chains, TVL and age decide the action, the capital, the hold and
  // every cost and time. No name is special-cased.
  function mainChain(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function stakeFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function hasWord(text, words) {
    return words.some(function (w) { return text.indexOf(w) >= 0; });
  }
  function planAction(p, amount, net) {
    const c = (p.category || '').toLowerCase();
    const label = p.name;
    if (hasWord(c, ['lend', 'cdp', 'collateral'])) return 'Supply $' + amount + ' of USDC to ' + label + ' on ' + net + ' and keep the position open.';
    if (hasWord(c, ['dex', 'yield', 'leveraged farm'])) return 'Provide $' + amount + ' of liquidity to ' + label + "'s main pool on " + net + ' and keep the position open.';
    if (hasWord(c, ['bridge'])) return 'Bridge $' + amount + ' of USDC to ' + net + ' through ' + label + ' and use the bridged funds in its app.';
    if (hasWord(c, ['staking', 'restak'])) return 'Stake $' + amount + " of the chain's staking asset through " + label + ' and keep the receipt token.';
    if (hasWord(c, ['perpetual', 'derivative'])) return 'Deposit $' + amount + ' of USDC as margin on ' + label + ' and open one small hedged position.';
    if (hasWord(c, ['prediction'])) return 'Fund $' + amount + ' and place one market position on ' + label + '.';
    if (hasWord(c, ['curator', 'allocator'])) return 'Deposit $' + amount + ' into a ' + label + ' vault on ' + net + ' and keep the vault shares.';
    if (hasWord(c, ['stable'])) return 'Mint or deposit $' + amount + ' of the stable asset through ' + label + ' on ' + net + '.';
    if (hasWord(c, ['rwa'])) return 'Mint $' + amount + " of the protocol's yield asset on " + net + ' and hold it.';
    if (hasWord(c, ['insurance'])) return 'Buy $' + amount + ' of cover from ' + label + ' on ' + net + ' and keep the policy.';
    if (hasWord(c, ['basis'])) return 'Deposit $' + amount + ' of USDC into ' + label + "'s basis vault on " + net + ' and hold the shares.';
    return 'Deposit $' + amount + ' of USDC into ' + label + ' on ' + net + ' and keep the position open.';
  }
  function formatStep(step) {
    let s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s += " Hold the position and check the protocol's own page.";
    return s;
  }
  function planSteps(p) {
    const net = mainChain(p);
    const amount = stakeFor(p);
    const hold = holdFor(p.age_days);
    const steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: planAction(p, amount, net), cost: '$' + amount + ' of capital and about $' + (amount >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Do one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + amount + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page from the link it publishes itself, and never pay anyone to claim for you.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it cleanly.', cost: 'nothing but the log', time: '5 minutes' }
    ];
    return steps.map(formatStep);
  }

  function loadHash() {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const params = new URLSearchParams(hash);
    if (params.get('q')) state.query = params.get('q');
    if (params.get('p')) state.picked = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('page')) state.pageNo = Math.max(1, parseInt(params.get('page'), 10) || 1);
  }
  function saveHash() {
    const params = new URLSearchParams();
    if (state.query) params.set('q', state.query);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.picked) params.set('p', state.picked);
    if (state.pageNo > 1) params.set('page', String(state.pageNo));
    const next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function visibleRows() {
    const q = state.query.trim().toLowerCase();
    return RADAR.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.floorTvl > 0 && r.tvl_usd < state.floorTvl) return false;
      if (!q) return true;
      const hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function orderedRows(list) {
    const key = state.sortKey;
    return list.slice().sort(function (a, b) {
      let av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = shownValue(a); bv = shownValue(b); }
      if (av < bv) return -state.sortDir;
      if (av > bv) return state.sortDir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function medianFor(category) {
    const vals = RADAR.rows.filter(function (r) { return (r.category || 'Other') === category; }).map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
    if (!vals.length) return null;
    return vals[Math.floor(vals.length / 2)];
  }

  function renderHeader() {
    return h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('span', { class: 'mark' }), h('span', { class: 'brand-name', text: 'Token Radar' })),
      h('div', { class: 'top-meta' },
        h('span', { text: 'Snapshot ' + RADAR.as_of }),
        h('span', { text: 'DefiLlama protocol index' }),
        h('span', { text: RADAR.model_version + ' model' })
      )
    );
  }

  function renderLede() {
    return h('section', { class: 'lede' },
      h('div', null,
        h('h1', { text: RADAR.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        h('p', null, 'The watchlist is the floor: every protocol with at least ', h('b', { text: '$' + Math.round(RADAR.floor_usd / 1e6) + 'M' }), ' of TVL and no token on record. The early radar adds ', h('b', { text: String(RADAR.early_size) }), ' more pre-token protocols below that floor and above it. Implied value is a model, not a promise and not a price.')
      ),
      h('div', { class: 'facts' },
        h('div', { class: 'fact' }, h('span', { text: 'Watchlist covered' }), h('b', { text: RADAR.watchlist_size + ' / ' + RADAR.watchlist_size })),
        h('div', { class: 'fact' }, h('span', { text: 'Pre-token rows scored' }), h('b', { text: String(RADAR.board_size) })),
        h('div', { class: 'fact' }, h('span', { text: 'Board TVL in total' }), h('b', { text: money(RADAR.total_tvl_usd) })),
        h('div', { class: 'fact' }, h('span', { text: 'Implied value in total' }), h('b', { text: money(RADAR.total_implied_usd) })),
        h('div', { class: 'fact' }, h('span', { text: 'Median implied value' }), h('b', { text: money(RADAR.median_implied_usd) })),
        h('div', { class: 'fact' }, h('span', { text: 'Live-token protocols set aside' }), h('b', { text: String(RADAR.live_size) }))
      )
    );
  }

  function renderPodium() {
    const top = RADAR.rows.slice(0, 3);
    const cards = top.map(function (r, i) {
      return h('button', { type: 'button', class: 'podium-card', onclick: function () { showDetail(r.slug); } },
        h('span', { class: 'rank', text: i === 0 ? 'RANK 1 - TOP PICK' : 'RANK ' + (i + 1) }),
        h('b', { text: r.name }),
        h('span', { class: 'big', text: money(r.implied_value_usd) + ' implied' }),
        h('span', { class: 'sub', text: money(r.tvl_usd) + ' TVL - ' + pct(r.change_7d) + ' in 7d - ' + (r.category || 'Other') })
      );
    });
    return h('div', { class: 'podium' }, cards);
  }

  function renderChart() {
    const top = (RADAR.categories || []).slice(0, 8);
    if (!top.length) return null;
    const max = top[0].tvl_usd || 1;
    const rows = top.map(function (c) {
      return h('div', { class: 'bar-row' },
        h('span', { class: 'cat', text: c.category + ' (' + c.count + ')' }),
        h('div', { class: 'bar-track', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(2, Math.round((c.tvl_usd / max) * 100)) + '%' })),
        h('span', { class: 'num', text: money(c.tvl_usd) })
      );
    });
    return h('section', { class: 'panel chart' },
      h('h2', { text: 'Where the pre-token TVL sits' }),
      h('p', { class: 'sub', text: 'Board TVL by category, top eight. Risk Curators and Onchain Capital Allocators dominate the watchlist; the early radar spreads far wider.' }),
      h('div', { class: 'bars' }, rows)
    );
  }

  function renderControls() {
    const categories = Array.from(new Set(RADAR.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    const chainCounts = {};
    RADAR.rows.forEach(function (r) { (r.chains || []).forEach(function (ch) { chainCounts[ch] = (chainCounts[ch] || 0) + 1; }); });
    const chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a]; }).slice(0, 20);
    const searchBox = h('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.query, 'aria-label': 'Search the board' });
    searchBox.addEventListener('input', function () { state.query = searchBox.value; state.pageNo = 1; saveHash(); paint(); });
    const catPick = h('select', { id: 'category', 'aria-label': 'Filter by category' },
      h('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return h('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catPick.addEventListener('change', function () { state.category = catPick.value; state.pageNo = 1; saveHash(); paint(); });
    const chainPick = h('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      h('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return h('option', { value: c, text: c + ' (' + chainCounts[c] + ')', selected: c === state.chain ? 'selected' : null }); })
    );
    chainPick.addEventListener('change', function () { state.chain = chainPick.value; state.pageNo = 1; saveHash(); paint(); });
    const tvlPick = h('select', { id: 'mintvl', 'aria-label': 'Minimum TVL' },
      [['0', 'Any TVL'], ['50000000', '$50M+'], ['100000000', '$100M+'], ['500000000', '$500M+'], ['1000000000', '$1B+']].map(function (o) {
        return h('option', { value: o[0], text: o[1], selected: String(state.floorTvl) === o[0] ? 'selected' : null });
      })
    );
    tvlPick.addEventListener('change', function () { state.floorTvl = parseInt(tvlPick.value, 10); state.pageNo = 1; saveHash(); paint(); });
    const preBtn = h('button', { type: 'button', 'aria-pressed': state.view === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.view = 'pre-token'; state.pageNo = 1; paint(); } });
    const liveBtn = h('button', { type: 'button', 'aria-pressed': state.view === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.view = 'live'; state.pageNo = 1; paint(); } });
    return h('div', { class: 'controls' },
      h('div', { class: 'field' }, h('label', { for: 'q', text: 'Search' }), searchBox),
      h('div', { class: 'field' }, h('label', { for: 'category', text: 'Category' }), catPick),
      h('div', { class: 'field' }, h('label', { for: 'chain', text: 'Chain' }), chainPick),
      h('div', { class: 'field' }, h('label', { for: 'mintvl', text: 'Min TVL' }), tvlPick),
      h('div', { class: 'field' }, h('span', { class: 'sub', text: 'Token status' }), h('div', { class: 'tabs' }, preBtn, liveBtn)),
      h('span', { class: 'count', text: state.view === 'pre-token' ? visibleRows().length + ' rows match' : RADAR.live.length + ' live-token protocols' })
    );
  }

  function sortButton(key, label) {
    return h('th', { scope: 'col' },
      h('button', { type: 'button', onclick: function () { if (state.sortKey === key) state.sortDir = -state.sortDir; else { state.sortKey = key; state.sortDir = -1; } paint(); } },
        label,
        state.sortKey === key ? h('span', { 'aria-hidden': 'true', text: state.sortDir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function renderBoard() {
    const rows = orderedRows(visibleRows());
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (state.pageNo > pages) state.pageNo = pages;
    const start = (state.pageNo - 1) * PAGE_SIZE;
    const pageRows = rows.slice(start, start + PAGE_SIZE);
    if (rows.length === 0) {
      return h('div', { class: 'panel' }, h('div', { class: 'empty' },
        h('h2', { text: 'No protocol matches that filter' }),
        h('p', { text: 'Clear the search or pick another category to see the board again.' }),
        h('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.query = ''; state.category = 'all'; state.chain = 'all'; state.floorTvl = 0; state.pageNo = 1; saveHash(); paint(); } })
      ));
    }
    const max = Math.max.apply(null, rows.map(function (r) { return shownValue(r); }).concat([1]));
    const tbody = h('tbody');
    pageRows.forEach(function (r) {
      const growth = r.change_7d === null ? 'n/a' : pct(r.change_7d);
      const growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      const tr = h('tr', {
        'data-selected': state.picked === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { showDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showDetail(r.slug); } }
      },
        h('td', { class: 'num', text: String(r.rank) }),
        h('td', null, h('div', { class: 'name' },
          h('b', { text: r.name }),
          h('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        h('td', { class: 'num', text: money(r.tvl_usd) }),
        h('td', { class: 'num ' + growthClass, text: growth }),
        h('td', { class: 'num', text: ageLabel(r.age_days) }),
        h('td', null, h('div', { class: 'implied' },
          h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(3, Math.round((shownValue(r) / max) * 100)) + '%' })),
          h('span', { class: 'num', text: money(shownValue(r)) })
        )),
        h('td', null, h('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    const pager = h('div', { class: 'pager' },
      h('button', { class: 'button', type: 'button', disabled: state.pageNo <= 1 ? 'disabled' : null, text: 'Previous', onclick: function () { if (state.pageNo > 1) { state.pageNo -= 1; saveHash(); paint(); } } }),
      h('span', { class: 'pages', text: 'Page ' + state.pageNo + ' of ' + pages + ' - rows ' + (start + 1) + '-' + (start + pageRows.length) + ' of ' + rows.length }),
      h('button', { class: 'button', type: 'button', disabled: state.pageNo >= pages ? 'disabled' : null, text: 'Next', onclick: function () { if (state.pageNo < pages) { state.pageNo += 1; saveHash(); paint(); } } })
    );
    return h('div', { class: 'panel' },
      h('div', { class: 'table-wrap' },
        h('table', null,
          h('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' + (state.trial ? ' Sandbox values are live: the board itself uses the default constants.' : '') }),
          h('thead', null, h('tr', null,
            sortButton('implied', 'Rank'),
            sortButton('name', 'Protocol'),
            sortButton('tvl', 'TVL'),
            sortButton('growth', '7d'),
            sortButton('age', 'Age'),
            sortButton('implied', 'Implied value'),
            h('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      ),
      pager
    );
  }

  function renderLive() {
    const tbody = h('tbody');
    RADAR.live.forEach(function (r) {
      tbody.appendChild(h('tr', null,
        h('td', { class: 'num', text: 'live' }),
        h('td', null, h('div', { class: 'name' }, h('b', { text: r.name }), h('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        h('td', { class: 'num', text: money(r.tvl_usd) }),
        h('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) }),
        h('td', { class: 'num', text: money(r.mcap_usd) }),
        h('td', null, h('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return h('div', { class: 'panel' },
      h('div', { class: 'table-wrap' },
        h('table', null,
          h('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Status' }), h('th', { scope: 'col', text: 'Protocol' }), h('th', { scope: 'col', text: 'TVL' }), h('th', { scope: 'col', text: '7d' }), h('th', { scope: 'col', text: 'Market cap' }), h('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function renderModel() {
    const m = RADAR.model;
    const baseSlider = h('input', { type: 'range', id: 'base', min: '0.1', max: '0.5', step: '0.05', value: String(state.baseMult), 'aria-label': 'Base multiple' });
    const growthSlider = h('input', { type: 'range', id: 'growthw', min: '0', max: '1', step: '0.1', value: String(state.growthWeight), 'aria-label': 'Growth weight' });
    const baseOut = h('output', { text: 'x' + state.baseMult.toFixed(2) });
    const growthOut = h('output', { text: 'x' + state.growthWeight.toFixed(1) });
    baseSlider.addEventListener('input', function () { state.baseMult = parseFloat(baseSlider.value); state.trial = true; baseOut.textContent = 'x' + state.baseMult.toFixed(2); paint(); });
    growthSlider.addEventListener('input', function () { state.growthWeight = parseFloat(growthSlider.value); state.trial = true; growthOut.textContent = 'x' + state.growthWeight.toFixed(1); paint(); });
    const reset = h('button', { class: 'button', type: 'button', text: 'Reset to board constants', onclick: function () { state.baseMult = RADAR.model.base_multiple; state.growthWeight = RADAR.model.growth_weight; state.trial = false; paint(); } });
    return h('section', { class: 'panel model' },
      h('h2', { text: 'How implied value is computed' }),
      h('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      h('div', { class: 'formula' },
        'implied = round( tvl_usd x ' + m.base_multiple + ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + min(chains - 1, 5) x ' + m.breadth_per_chain + ') )'
      ),
      h('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Chain breadth adds at most 10% for deployment on more chains. The early radar is every rankable pre-token protocol the watchlist leaves out, and the live-token protocols are set aside with their market caps shown.' }),
      h('div', { class: 'sandbox' },
        h('h3', { text: 'Try the model' }),
        h('p', { class: 'sub', text: 'Move a slider and the table re-ranks live with the same function. This changes only this page: the board file keeps the constants above.' }),
        h('div', { class: 'sliders' },
          h('div', { class: 'slider' }, h('label', { for: 'base', text: 'Base multiple (TVL share)' }), baseSlider, baseOut),
          h('div', { class: 'slider' }, h('label', { for: 'growthw', text: 'Growth weight' }), growthSlider, growthOut)
        ),
        reset
      )
    );
  }

  function renderNotes() {
    return h('section', { class: 'panel note' },
      h('h2', { text: 'Read this before you farm anything' }),
      h('p', null, '“No token” here means the snapshot records no token for the protocol. It is not proof the protocol has none, and it is not a promise one is coming. Implied value is this dashboard’s own estimate from TVL, growth, age and chain breadth; it is not a price, a valuation or a prediction of an airdrop.'),
      h('p', null, 'Farm plans name concrete costs and times, but gas and prices move, and a protocol can change its rules. Never pay anyone to claim for you, and claim only from a link the protocol itself publishes. Snapshot ', h('b', { text: RADAR.as_of }), ' - the data does not update.'),
      h('p', { class: 'sub', text: 'Source: ' + RADAR.source })
    );
  }

  const dialog = h('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.picked = null; saveHash(); });

  function showDetail(slug) {
    const rec = RADAR.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!rec) return;
    state.picked = slug;
    saveHash();
    dialog.textContent = '';
    const plan = planSteps(rec);
    const median = medianFor(rec.category || 'Other');
    const medianText = median === null ? 'n/a' : money(median);
    const stake = stakeFor(rec);
    const recomputed = scoreRow(rec, RADAR.model);
    const matchNote = recomputed === rec.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.';
    dialog.appendChild(h('div', { class: 'detail-head' },
      h('div', null,
        h('span', { class: 'brand-name', text: 'Rank ' + rec.rank + ' of ' + RADAR.board_size }),
        h('h2', { id: 'detail-title', text: rec.name }),
        h('p', { class: 'sub', text: (rec.category || 'Other') + ' on ' + (rec.chains && rec.chains.length ? rec.chains.join(', ') : 'an unnamed chain') })
      ),
      h('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(h('section', { class: 'detail-section' },
      h('h3', { text: 'Implied value' }),
      h('div', { class: 'equation' },
        h('div', null, h('span', { text: 'TVL' }), h('b', { class: 'num', text: money(rec.tvl_usd) })),
        h('div', null, h('span', { text: 'Seven-day growth' }), h('b', { class: 'num', text: pct(rec.change_7d) })),
        h('div', null, h('span', { text: 'Age with no token' }), h('b', { class: 'num', text: ageLabel(rec.age_days) })),
        h('div', null, h('span', { text: 'Chains' }), h('b', { class: 'num', text: String((rec.chains || []).length) })),
        h('div', null, h('span', { text: 'Growth multiplier' }), h('b', { class: 'num', text: mult4(rec.growth_multiplier) })),
        h('div', null, h('span', { text: 'Maturity multiplier' }), h('b', { class: 'num', text: mult4(rec.maturity_multiplier) })),
        h('div', null, h('span', { text: 'Breadth multiplier' }), h('b', { class: 'num', text: mult4(rec.breadth_multiplier) })),
        h('div', null, h('span', { text: 'Implied value' }), h('b', { class: 'num', text: money(rec.implied_value_usd) })),
        h('div', null, h('span', { text: 'Category median implied' }), h('b', { class: 'num', text: medianText }))
      ),
      h('p', { class: 'sub', text: 'Model ' + RADAR.model_version + ': the same function scores every protocol. The page recomputes this row as ' + money(recomputed) + matchNote + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(h('section', { class: 'detail-section' },
      h('h3', { text: 'Farm plan' }),
      h('p', { class: 'sub', text: 'About $' + stake + ' of capital, plus roughly $10-15 of gas across the plan. Six steps, each with its cost and time.' }),
      h('ol', { class: 'steps' }, plan.map(function (s) {
        const at = s.indexOf(' Cost: ');
        const action = at >= 0 ? s.slice(0, at) : s;
        const tail = at >= 0 ? s.slice(at + 1) : '';
        return h('li', null, h('b', { text: action }), h('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function paint() {
    app.textContent = '';
    const shell = h('div', { class: 'shell' });
    shell.appendChild(renderHeader());
    shell.appendChild(renderLede());
    shell.appendChild(renderPodium());
    const chart = renderChart();
    if (chart) shell.appendChild(chart);
    shell.appendChild(renderControls());
    shell.appendChild(state.view === 'pre-token' ? renderBoard() : renderLive());
    if (state.view === 'pre-token') shell.appendChild(renderModel());
    shell.appendChild(renderNotes());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.picked) showDetail(state.picked);
  }

  loadHash();
  paint();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
