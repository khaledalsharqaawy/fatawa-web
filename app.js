/* موسوعة الفتاوى — نسخة الويب. تعمل من غير سيرفر ومن غير إنترنت. */
(function () {
  "use strict";

  var S = window.FATAWA_S;
  var nodes = S.nodes;
  var QS = parseQ(window.FATAWA_Q);
  var BAZ = parseMap(window.FATAWA_B);
  var TOTAL = QS.length;
  var BAZ_OFFSET = 10000000;

  var postings = null;      // token -> [[num, tf], ...]
  var df = null;            // token -> document count
  var indexReady = false;
  var building = false;

  var scopeNode = 0;        // section the search is limited to (0 = everywhere)
  var scopeTitle = "";
  var lastQuery = "";
  var lastNums = null;
  var shown = 0;
  var currentList = [];

  var el = {
    q: document.getElementById("q"),
    form: document.getElementById("searchForm"),
    go: document.getElementById("go"),
    mic: document.getElementById("mic"),
    allWords: document.getElementById("allWords"),
    allScope: document.getElementById("allScope"),
    scopeNote: document.getElementById("scopeNote"),
    status: document.getElementById("status"),
    crumbs: document.getElementById("crumbs"),
    viewTitle: document.getElementById("viewTitle"),
    list: document.getElementById("list"),
    empty: document.getElementById("empty"),
    count: document.getElementById("count"),
    secs: document.getElementById("secs"),
    main: document.getElementById("main")
  };

  // ---------------------------------------------------------------- data

  function parseQ(arr) {
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      out.push({ aid: arr[i][0], title: arr[i][1] });
    }
    return out;
  }

  function parseMap(obj) {
    return obj || {};
  }

  function q(num) {
    var i = num - 1;
    return (i >= 0 && i < TOTAL) ? QS[i] : null;
  }

  function isBaz(num) {
    var x = q(num);
    return x ? x.aid >= BAZ_OFFSET : false;
  }

  function sourceName(num) {
    return isBaz(num) ? "فتاوى ابن باز" : "الإسلام سؤال وجواب";
  }

  function urlOf(num) {
    var x = q(num);
    if (!x) return "";
    if (x.aid >= BAZ_OFFSET) {
      var id = x.aid - BAZ_OFFSET;
      var slug = BAZ[id] || "";
      return "https://binbaz.org.sa/fatwas/" + id + "/" + slug;
    }
    return "https://islamqa.info/ar/answers/" + x.aid;
  }

  function arabicNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[+d]; });
  }

  function node(id) { return nodes[id] || null; }

  var subCache = {};
  function subtree(id) {
    if (subCache[id]) return subCache[id];
    var out = [], seen = {};
    (function walk(nid) {
      var n = node(nid);
      if (!n) return;
      for (var i = 0; i < n.q.length; i++) {
        var num = n.q[i];
        if (!seen[num]) { seen[num] = 1; out.push(num); }
      }
      for (var j = 0; j < n.c.length; j++) walk(n.c[j]);
    })(id);
    subCache[id] = out;
    return out;
  }

  // ---------------------------------------------------------------- text search

  var STOP_RAW = "ما حكم هل في من علي عن الي هو هي هذا هذه ذلك التي الذي الذين اذا كان كانت يكون لا لم لن ان انا انت نحن هم ثم او و مع بين كيف ماذا لماذا متي اين ايضا قد كل بعض هناك حول عند بعد قبل";
  var STOP = {};
  STOP_RAW.split(" ").forEach(function (w) { STOP[norm(w)] = 1; });

  function norm(s) {
    var out = [];
    s = String(s).toLowerCase();
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i), o = s.charCodeAt(i);
      if ((o >= 0x064B && o <= 0x065F) || o === 0x0640 || o === 0x0670) continue;
      if ("أإآٱ".indexOf(ch) >= 0) out.push("ا");
      else if ("ىئ".indexOf(ch) >= 0) out.push("ي");
      else if (ch === "ة") out.push("ه");
      else if (ch === "ؤ") out.push("و");
      else if (o >= 0x0660 && o <= 0x0669) out.push(String.fromCharCode(48 + o - 0x0660));
      else if (o >= 0x06F0 && o <= 0x06F9) out.push(String.fromCharCode(48 + o - 0x06F0));
      else if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || (o >= 0x0621 && o <= 0x064A)) out.push(ch);
      else out.push(" ");
    }
    return out.join("");
  }

  function stem(w) {
    var pre = ["وبال", "وال", "بال", "كال", "فال", "لل", "ال", "و", "ب", "ل", "ف"];
    for (var i = 0; i < pre.length; i++) {
      var p = pre[i];
      if (w.length >= p.length + 3 && w.indexOf(p) === 0) { w = w.slice(p.length); break; }
    }
    var suf = ["ات", "ون", "ين", "ان", "ها", "هم", "ه", "ي", "ا"];
    for (var j = 0; j < suf.length; j++) {
      var s = suf[j];
      if (w.length >= s.length + 3 && w.slice(-s.length) === s) { w = w.slice(0, -s.length); break; }
    }
    return w;
  }

  function tokens(s) {
    var parts = norm(s).split(" "), out = [];
    for (var i = 0; i < parts.length; i++) {
      var w = parts[i];
      if (!w || STOP[w]) continue;
      out.push(stem(w));
    }
    return out;
  }

  function buildIndex(onDone) {
    if (indexReady) { onDone(); return; }
    if (building) { setTimeout(function () { buildIndex(onDone); }, 150); return; }
    building = true;
    setStatus("بجهّز البحث أول مرة، لحظة…");
    setTimeout(function () {
      postings = {};
      df = {};
      for (var i = 0; i < TOTAL; i++) {
        var num = i + 1;
        var toks = tokens(QS[i].title);
        var seen = {};
        for (var t = 0; t < toks.length; t++) {
          var k = toks[t];
          if (!postings[k]) postings[k] = [];
          var entry = seen[k];
          if (entry) { entry[1]++; }
          else { entry = [num, 1]; seen[k] = entry; postings[k].push(entry); }
        }
        for (var kk in seen) df[kk] = (df[kk] || 0) + 1;
      }
      indexReady = true;
      building = false;
      setStatus("");
      onDone();
    }, 30);
  }

  function search(text, allWords, scope) {
    var qt = tokens(text);
    if (!qt.length) return [];
    var scores = {}, matched = {};
    var n = TOTAL;
    for (var i = 0; i < qt.length; i++) {
      var t = qt[i];
      var list = postings[t];
      if (list && list.length) {
        var idf = Math.log(1 + n / (1 + list.length));
        for (var j = 0; j < list.length; j++) {
          var num = list[j][0], tf = list[j][1] * 3;
          matched[num] = (matched[num] || 0) + 1;
          scores[num] = (scores[num] || 0) + idf * (tf * 2.2) / (tf + 1.2);
        }
        continue;
      }
      // prefix fallback, same spirit as the desktop edition
      var idf2 = Math.log(1 + n);
      var any = false;
      for (var k in postings) {
        if (k.length >= 3 && t.length >= 3 && (k.indexOf(t) === 0 || t.indexOf(k) === 0)) {
          any = true;
          var pl = postings[k];
          for (var z = 0; z < pl.length; z++) {
            var nn = pl[z][0];
            if (!matched[nn]) {
              matched[nn] = 1;
              scores[nn] = (scores[nn] || 0) + idf2 * 0.8;
            }
          }
        }
      }
      if (!any) { /* nothing */ }
    }
    var inScope = null;
    if (scope) {
      inScope = {};
      for (var s = 0; s < scope.length; s++) inScope[scope[s]] = 1;
    }
    var hits = [];
    for (var num2 in matched) {
      var m = matched[num2];
      if (allWords && m < qt.length) continue;
      if (inScope && !inScope[num2]) continue;
      hits.push([+num2, scores[num2] + m * 2]);
    }
    hits.sort(function (a, b) { return b[1] - a[1] || a[0] - b[0]; });
    return hits.map(function (h) { return h[0]; });
  }

  // ---------------------------------------------------------------- number search

  function asNumber(text) {
    var s = norm(text).replace(/[^\x20-\x7E\u0600-\u06FF]/g, " ").trim();
    s = s.replace(/الفتوى|فتوى|فتوي|سؤال|رقم/g, " ").replace(/\s+/g, " ").trim();
    if (/^[0-9]{1,7}$/.test(s)) return parseInt(s, 10);
    return null;
  }

  // ---------------------------------------------------------------- ui helpers

  function setStatus(msg) {
    el.status.textContent = msg || "";
  }

  function clear() {
    while (el.list.firstChild) el.list.removeChild(el.list.firstChild);
    el.empty.hidden = true;
  }

  function button(label, sub, onClick) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "item";
    b.textContent = label;
    if (sub) {
      var s = document.createElement("span");
      s.className = "tag";
      s.textContent = sub;
      b.appendChild(s);
    }
    b.addEventListener("click", onClick);
    return b;
  }

  function focusTitle(t) {
    el.viewTitle.textContent = t;
    try { el.viewTitle.focus(); } catch (e) {}
  }

  function crumbs(parts) {
    el.crumbs.innerHTML = "";
    for (var i = 0; i < parts.length; i++) {
      if (i) el.crumbs.appendChild(document.createTextNode(" ‹ "));
      if (parts[i].href) {
        var a = document.createElement("a");
        a.href = parts[i].href;
        a.textContent = parts[i].text;
        el.crumbs.appendChild(a);
      } else {
        var sp = document.createElement("span");
        sp.textContent = parts[i].text;
        el.crumbs.appendChild(sp);
      }
    }
  }

  // ---------------------------------------------------------------- views

  function home() {
    scopeNode = 0;
    scopeTitle = "";
    updateScopeNote();
    crumbs([{ text: "المصادر" }]);
    focusTitle("المصادر");
    clear();
    [-1, -2].forEach(function (id) {
      var n = node(id);
      if (!n) return;
      var count = id === -1 ? 31902 : 24133;
      el.list.appendChild(button(n.t, arabicNum(count) + " فتوى", function () { location.hash = "#/s/" + id; }));
    });
    setStatus("اختار مصدر الفتاوى.");
  }

  function section(id) {
    var n = node(id);
    if (!n) { location.hash = "#/"; return; }
    scopeNode = id;
    scopeTitle = n.t;
    updateScopeNote();
    var kids = n.c.filter(function (c) { return node(c); });
    crumbs([{ text: "المصادر", href: "#/" }, { text: n.t }]);
    focusTitle(n.t);
    clear();
    if (n.p) {
      var p = node(n.p);
      el.list.appendChild(button("⬆ رجوع إلى: " + (p ? p.t : "الأقسام"), "رجوع قسم أعلى", function () {
        location.hash = p ? "#/s/" + n.p : "#/";
      }));
    }
    kids.forEach(function (cid) {
      var k = node(cid);
      var cnt = k.n || k.q.length;
      el.list.appendChild(button(k.t, "قسم فرعي — " + arabicNum(cnt) + " فتوى", function () { location.hash = "#/s/" + cid; }));
    });
    currentList = n.q.slice();
    shown = 0;
    moreQuestions();
    setStatus("قسم " + n.t + ". " + arabicNum(kids.length) + " قسم فرعي، و" + arabicNum(n.q.length)
      + " فتوى هنا. للبحث جوه القسم استخدم خانة البحث فوق.");
  }

  function moreQuestions() {
    var old = document.getElementById("moreBtn");
    if (old) old.parentNode.removeChild(old);
    var chunk = currentList.slice(shown, shown + 150);
    shown += chunk.length;
    chunk.forEach(function (num) {
      var x = q(num);
      if (!x) return;
      el.list.appendChild(button("سؤال رقم " + arabicNum(num) + ": " + x.title, sourceName(num),
        function () { location.hash = "#/q/" + num; }));
    });
    if (shown < currentList.length) {
      var b = document.createElement("button");
      b.type = "button";
      b.id = "moreBtn";
      b.className = "item";
      b.textContent = "المزيد (" + arabicNum(currentList.length - shown) + " فاضل)";
      b.addEventListener("click", moreQuestions);
      el.list.appendChild(b);
    }
  }

  function question(num) {
    var x = q(num);
    if (!x) { setStatus("مفيش فتوى بالرقم ده."); location.hash = "#/"; return; }
    crumbs([{ text: "المصادر", href: "#/" }, { text: "فتوى رقم " + arabicNum(num) }]);
    focusTitle("سؤال رقم " + arabicNum(num));
    clear();
    var card = document.createElement("div");
    card.className = "card";

    var h3 = document.createElement("h3");
    h3.textContent = x.title;
    card.appendChild(h3);

    var meta = document.createElement("p");
    meta.className = "meta";
    meta.textContent = "المصدر: " + sourceName(num) + " — رقم الفتوى " + arabicNum(num);
    card.appendChild(meta);

    var note = document.createElement("p");
    note.textContent = "نص الفتوى بيتقرا من موقع المصدر، لأن المتصفح مش بيسمح للتطبيقات تقرا صفحات المواقع التانية.";
    card.appendChild(note);

    var actions = document.createElement("div");
    actions.className = "actions";
    var a = document.createElement("a");
    a.className = "linkbtn";
    a.href = urlOf(num);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "افتح الفتوى على " + sourceName(num);
    actions.appendChild(a);

    var copy = document.createElement("button");
    copy.type = "button";
    copy.className = "ghost";
    copy.textContent = "انسخ رابط الفتوى";
    copy.addEventListener("click", function () {
      var link = location.origin + location.pathname + "#/q/" + num;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(link).then(function () { setStatus("اتنسخ الرابط."); },
          function () { setStatus("مش قادر أنسخ. الرابط في شريط العنوان."); });
      } else {
        setStatus("الرابط في شريط العنوان.");
      }
    });
    actions.appendChild(copy);
    card.appendChild(actions);
    el.list.appendChild(card);

    var near = document.createElement("button");
    near.type = "button";
    near.className = "item";
    near.textContent = "ابحث في القسم اللي فيه الفتوى دي";
    near.addEventListener("click", function () {
      var owner = ownerSection(num);
      if (owner) location.hash = "#/s/" + owner;
      else location.hash = "#/";
    });
    el.list.appendChild(near);

    setStatus("فتوى رقم " + arabicNum(num) + ": " + x.title + ". المصدر: " + sourceName(num) + ".");
  }

  function ownerSection(num) {
    var found = null;
    (function walk(id) {
      if (found) return;
      var n = node(id);
      if (!n) return;
      if (n.q.indexOf(num) >= 0) { found = id; return; }
      for (var i = 0; i < n.c.length && !found; i++) walk(n.c[i]);
    })(-1);
    if (!found) {
      (function walk2(id) {
        if (found) return;
        var n = node(id);
        if (!n) return;
        if (n.q.indexOf(num) >= 0) { found = id; return; }
        for (var i = 0; i < n.c.length && !found; i++) walk2(n.c[i]);
      })(-2);
    }
    return found;
  }

  // ---------------------------------------------------------------- searching

  function updateScopeNote() {
    if (scopeNode) {
      el.scopeNote.textContent = "بتبحث جوه قسم: " + scopeTitle + " (وكل اللي تحته).";
      el.allScope.parentNode.hidden = false;
    } else {
      el.scopeNote.textContent = "بتبحث في كل الفهرس: " + arabicNum(TOTAL) + " فتوى.";
      el.allScope.checked = false;
      el.allScope.parentNode.hidden = true;
    }
  }

  function runSearch(text) {
    text = (text || "").trim();
    if (!text) { setStatus("اكتب كلمة الأول."); return; }
    lastQuery = text;
    var all = el.allWords.checked;
    var scoped = scopeNode && !el.allScope.checked ? scopeNode : 0;
    setStatus("بيدور…");

    buildIndex(function () {
      var direct = asNumber(text);
      if (direct !== null) {
        if (direct < 1 || direct > TOTAL) {
          setStatus("مفيش فتوى بالرقم " + arabicNum(direct) + ". الأرقام من ١ لـ " + arabicNum(TOTAL) + ".");
          return;
        }
        if (scoped) {
          var inside = subtree(scoped).indexOf(direct) >= 0;
          if (!inside) {
            setStatus("الفتوى رقم " + arabicNum(direct) + " مش جوه قسم " + scopeTitle + ".");
            showOpenAnyway(direct);
            return;
          }
        }
        location.hash = "#/q/" + direct;
        return;
      }

      var scope = scoped ? subtree(scoped) : null;
      var nums = search(text, all, scope);
      lastNums = nums;
      showResults(nums, text, scoped);
    });
  }

  function showOpenAnyway(num) {
    clear();
    var b = button("افتح الفتوى رقم " + arabicNum(num) + " على العموم", "مش جوه القسم ده", function () {
      location.hash = "#/q/" + num;
    });
    el.list.appendChild(b);
  }

  function showResults(nums, text, scoped) {
    clear();
    var title = "نتايج البحث";
    focusTitle(title);
    crumbs([{ text: "المصادر", href: "#/" }, { text: title }]);
    currentList = nums.slice();
    shown = 0;
    var chunk = currentList.slice(0, 150);
    shown = chunk.length;
    chunk.forEach(function (num) {
      var x = q(num);
      if (!x) return;
      el.list.appendChild(button("سؤال رقم " + arabicNum(num) + ": " + x.title, sourceName(num),
        function () { location.hash = "#/q/" + num; }));
    });
    if (shown < currentList.length) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "item";
      b.textContent = "المزيد (" + arabicNum(currentList.length - shown) + " فاضل)";
      b.addEventListener("click", function () {
        var next = currentList.slice(shown, shown + 150);
        shown += next.length;
        next.forEach(function (num) {
          var x = q(num);
          if (!x) return;
          el.list.appendChild(button("سؤال رقم " + arabicNum(num) + ": " + x.title, sourceName(num),
            function () { location.hash = "#/q/" + num; }));
        });
        if (shown >= currentList.length) b.parentNode.removeChild(b);
        else b.textContent = "المزيد (" + arabicNum(currentList.length - shown) + " فاضل)";
      });
      el.list.appendChild(b);
    }

    if (!nums.length) {
      var msg = scoped
        ? "مفيش نتايج في القسم ده لـ " + text + "."
        : "مفيش نتايج لـ " + text + ". جرّب كلمة أقل أو كلمة تانية.";
      setStatus(msg);
      el.empty.hidden = false;
      el.empty.textContent = msg;
      if (scoped) {
        var all = button("ابحث في كل الفهرس", "بدل القسم ده", function () {
          el.allScope.checked = true;
          runSearch(text);
        });
        el.list.appendChild(all);
      }
      return;
    }
    setStatus("لقيت " + arabicNum(nums.length) + " فتوى" + (nums.length >= 300 ? " (أول ٣٠٠ نتيجة)" : "")
      + (scoped ? " في قسم " + scopeTitle : "") + ".");
  }

  // ---------------------------------------------------------------- voice

  var rec = null;
  var listening = false;

  function setupVoice() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      el.mic.hidden = true;
      el.scopeNote.textContent += " (البحث الصوتي مش مدعوم في المتصفح ده — اكتب الكلمة.)";
      return;
    }
    rec = new SR();
    rec.lang = "ar-EG";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = function () {
      listening = true;
      el.mic.setAttribute("aria-pressed", "true");
      setStatus("بتكلم…");
    };
    rec.onend = function () {
      listening = false;
      el.mic.setAttribute("aria-pressed", "false");
    };
    rec.onerror = function (e) {
      listening = false;
      el.mic.setAttribute("aria-pressed", "false");
      setStatus(e && e.error === "not-allowed"
        ? "المتصفح مش سامح بالميكروفون. اسمحله أو اكتب الكلمة."
        : "ماسمعتش، جرب تاني.");
    };
    rec.onresult = function (ev) {
      var text = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
      if (!text) { setStatus("ماسمعتش، جرب تاني."); return; }
      el.q.value = text;
      setStatus("سمعت: " + text);
      runSearch(text);
    };
    el.mic.addEventListener("click", function () {
      if (!rec) return;
      if (listening) { rec.stop(); return; }
      try { rec.start(); } catch (e) { setStatus("مش قادر أفتح الميكروفون."); }
    });
  }

  // ---------------------------------------------------------------- routing

  function route() {
    var h = location.hash || "#/";
    var m;
    if ((m = h.match(/^#\/s\/(-?\d+)$/))) { section(parseInt(m[1], 10)); return; }
    if ((m = h.match(/^#\/q\/(\d+)$/))) { question(parseInt(m[1], 10)); return; }
    if ((m = h.match(/^#\/search\/(\d+)\/(.*)$/))) {
      scopeNode = parseInt(m[1], 10) || 0;
      scopeTitle = scopeNode ? (node(scopeNode) ? node(scopeNode).t : "") : "";
      updateScopeNote();
      var text = decodeURIComponent(m[2] || "");
      el.q.value = text;
      runSearch(text);
      return;
    }
    home();
  }

  el.form.addEventListener("submit", function (e) {
    e.preventDefault();
    runSearch(el.q.value);
  });

  el.allScope.addEventListener("change", updateScopeNote);

  document.addEventListener("keydown", function (e) {
    if (e.key === "/" && document.activeElement !== el.q) {
      e.preventDefault();
      el.q.focus();
    } else if (e.key === "Escape" && scopeNode && document.activeElement !== el.q) {
      var n = node(scopeNode);
      location.hash = n && n.p ? "#/s/" + n.p : "#/";
    }
  });

  window.addEventListener("hashchange", route);

  // ---------------------------------------------------------------- start

  el.count.textContent = arabicNum(TOTAL);
  el.secs.textContent = arabicNum(Object.keys(nodes).length - 2);
  document.getElementById("sub").textContent =
    "الإسلام سؤال وجواب وفتاوى ابن باز — " + arabicNum(TOTAL) + " فتوى في الفهرس";
  updateScopeNote();
  setupVoice();
  route();
  // build the search index quietly in the background so the first search is instant
  setTimeout(function () { buildIndex(function () { }); }, 600);
})();
