/* Nawabian Feed frontend.
   Identity is the same browser id as the chat (localStorage ns_client_id);
   the Feed name shown here is never shown in chat. All user text is
   HTML-escaped before it reaches the page. */
(function () {
  'use strict';

  var API_BASE = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
    ? 'http://127.0.0.1:3000'
    : 'https://nawabian-strangers-server.onrender.com';

  var LS_ID = 'ns_client_id';
  var LS_THEME = 'ns_theme';

  function getClientId() {
    var id = null;
    try { id = localStorage.getItem(LS_ID); } catch (e) {}
    if (!id) {
      id = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            var r = Math.random() * 16 | 0;
            var v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
          });
      try { localStorage.setItem(LS_ID, id); } catch (e) {}
    }
    return id;
  }
  var clientId = getClientId();

  /* ---------- small helpers ---------- */

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function timeAgo(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    var diff = Date.now() - t;
    if (diff < 0) diff = 0;
    var sec = Math.floor(diff / 1000);
    if (sec < 60) return 'Just now';
    var min = Math.floor(sec / 60);
    if (min < 60) return min + (min === 1 ? ' minute ago' : ' minutes ago');
    var hr = Math.floor(min / 60);
    if (hr < 24) return hr + (hr === 1 ? ' hour ago' : ' hours ago');
    var day = Math.floor(hr / 24);
    if (day < 7) return day + (day === 1 ? ' day ago' : ' days ago');
    var d = new Date(t);
    var opts = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('en-GB', opts);
  }

  function fmtDateTime(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    return new Date(t).toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: 'numeric', minute: '2-digit'
    });
  }

  function fmtDate(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    return new Date(t).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  var PRIVACY_LABELS = {
    'public': 'Public',
    'friends': 'Friends',
    'only_me': 'Only me',
    'only-me': 'Only me',
    'private': 'Only me',
    'me': 'Only me'
  };
  function privacyLabel(value) {
    return PRIVACY_LABELS[String(value || 'public').toLowerCase()] || 'Public';
  }
  function privacyValue(value) {
    var v = String(value || 'public').toLowerCase();
    if (v === 'friends') return 'friends';
    if (v === 'only_me' || v === 'only-me' || v === 'private' || v === 'me') return 'only_me';
    return 'public';
  }
  function privacyOptions(selected) {
    var current = privacyValue(selected);
    return ['public', 'friends', 'only_me'].map(function (v) {
      return '<option value="' + v + '"' + (v === current ? ' selected' : '') + '>' +
        PRIVACY_LABELS[v] + '</option>';
    }).join('');
  }

  function profileUrl(id) {
    return '/feed/profile/?id=' + encodeURIComponent(id);
  }
  function postUrl(id) {
    return '/feed/post/?id=' + encodeURIComponent(id);
  }

  /* ---------- drawn SVG icons (no emoji UI icons) ---------- */

  function svgIcon(paths, filled) {
    return '<svg viewBox="0 0 24 24" fill="' + (filled ? 'currentColor' : 'none') +
      '" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }
  var ICON = {
    man: svgIcon('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.8-3.8 3.8-6 7.5-6s6.7 2.2 7.5 6"/>'),
    dots: svgIcon('<circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>' +
      '<circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none"/>'),
    like: svgIcon('<path d="M7 21V10"/><path d="M7 10l4.2-6.2c1.6 0 2.6 1 2.5 2.6L13.2 10H20a1.5 1.5 0 0 1 1.5 1.8l-1.1 6.6A2 2 0 0 1 18.4 20H7"/>'),
    comment: svgIcon('<path d="M21 12a8 8 0 0 1-8 8H4l-1 1V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/><path d="M8.5 11h7M8.5 14.5h4.5"/>'),
    share: svgIcon('<path d="M13 5.5L20 12l-7 6.5v-4C7.5 14.5 4.8 16.3 3 20c.3-6.5 3.4-10.3 10-11z"/>')
  };

  function avatarHtml(cls) {
    return '<span class="avatar' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' +
      ICON.man + '</span>';
  }

  /* ---------- API ---------- */

  function apiRequest(method, path, params, body) {
    var url = API_BASE + path;
    if (method === 'GET') {
      var qs = ['clientId=' + encodeURIComponent(clientId)];
      if (params) {
        Object.keys(params).forEach(function (key) {
          if (params[key] != null && params[key] !== '') {
            qs.push(encodeURIComponent(key) + '=' + encodeURIComponent(params[key]));
          }
        });
      }
      url += '?' + qs.join('&');
    }
    var opts = { method: method, headers: { 'Accept': 'application/json' } };
    if (method !== 'GET') {
      var payload = {};
      if (body) {
        Object.keys(body).forEach(function (key) { payload[key] = body[key]; });
      }
      payload.clientId = clientId;
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(payload);
    }
    var controller = ('AbortController' in window) ? new AbortController() : null;
    var timer = null;
    if (controller) {
      opts.signal = controller.signal;
      /* The free-tier server can take a while to wake; give it room. */
      timer = setTimeout(function () { controller.abort(); }, 90000);
    }
    return fetch(url, opts).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) {}
        if (!res.ok) {
          var message = (data && data.error)
            ? String(data.error)
            : 'Something went wrong. Please try again.';
          var err = new Error(message);
          err.status = res.status;
          throw err;
        }
        return data || {};
      });
    }, function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'AbortError') {
        throw new Error('The server is taking too long to respond. Please try again.');
      }
      throw new Error('Could not connect. Check your internet and try again.');
    });
  }
  function apiGet(path, params) { return apiRequest('GET', path, params, null); }
  function apiPost(path, body) { return apiRequest('POST', path, null, body || {}); }

  /* ---------- toast & modal ---------- */

  var toastTimer = null;
  function toast(message) {
    var el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3400);
  }

  function openModal(html) {
    closeModal();
    var root = $('#modalRoot');
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    root.appendChild(backdrop);
    backdrop.addEventListener('click', function (ev) {
      if (ev.target === backdrop) closeModal();
    });
    $all('[data-close]', backdrop).forEach(function (btn) {
      btn.addEventListener('click', closeModal);
    });
    var first = $('textarea, input, select', backdrop);
    if (first) setTimeout(function () { first.focus(); }, 50);
    return backdrop;
  }
  function closeModal() {
    $('#modalRoot').innerHTML = '';
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') { closeModal(); closeMenus(); }
  });

  function confirmModal(title, bodyText, confirmLabel, danger) {
    return new Promise(function (resolve) {
      var modal = openModal(
        '<h2>' + esc(title) + '</h2>' +
        (bodyText ? '<p>' + esc(bodyText) + '</p>' : '') +
        '<div class="modal-actions">' +
          '<button type="button" class="btn ghost" data-close>Cancel</button>' +
          '<button type="button" class="btn' + (danger ? ' danger' : '') + '" data-confirm>' +
            esc(confirmLabel) + '</button>' +
        '</div>'
      );
      $('[data-confirm]', modal).addEventListener('click', function () {
        closeModal();
        resolve(true);
      });
      $('[data-close]', modal).addEventListener('click', function () { resolve(false); });
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) resolve(false);
      });
    });
  }

  /* ---------- page / nav / theme ---------- */

  function currentPage() {
    var path = location.pathname.replace(/\/+$/, '');
    if (path === '/feed/friends') return 'friends';
    if (path === '/feed/notifications') return 'notifications';
    if (path === '/feed/profile') return 'profile';
    if (path === '/feed/post') return 'post';
    return 'home';
  }
  var page = currentPage();

  function setupChrome() {
    $all('.bottom-nav a').forEach(function (link) {
      if (link.getAttribute('data-nav') === page) link.classList.add('active');
    });
    var toggle = $('#themeToggle');
    if (toggle) {
      toggle.addEventListener('click', function () {
        var dark = document.documentElement.getAttribute('data-theme') === 'dark';
        if (dark) document.documentElement.removeAttribute('data-theme');
        else document.documentElement.setAttribute('data-theme', 'dark');
        try { localStorage.setItem(LS_THEME, dark ? 'light' : 'dark'); } catch (e) {}
      });
    }
  }

  function setBadge(unread) {
    var badge = $('#notifBadge');
    if (!badge) return;
    var n = Number(unread) || 0;
    if (n > 0) {
      badge.textContent = n > 99 ? '99+' : String(n);
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  function closeMenus() {
    $all('.menu').forEach(function (menu) { menu.remove(); });
  }
  document.addEventListener('click', function (ev) {
    if (!ev.target.closest || (!ev.target.closest('.menu') && !ev.target.closest('[data-menu-btn]'))) {
      closeMenus();
    }
  });

  var app = $('#app');
  var me = null; /* /api/feed/me response */

  /* ---------- comments ---------- */

  function commentHtml(comment) {
    var author = comment.author || {};
    var replies = (comment.replies || []).map(commentHtml).join('');
    return '<div class="comment" data-comment-id="' + esc(comment.id) + '">' +
      avatarHtml('small') +
      '<div class="comment-main">' +
        '<div class="comment-bubble">' +
          '<a class="comment-author" href="' + profileUrl(author.id) + '">' +
            esc(author.name || 'Stranger') + '</a>' +
          '<div class="comment-text">' + esc(comment.text) + '</div>' +
        '</div>' +
        '<div class="comment-meta">' +
          '<span>' + esc(timeAgo(comment.createdAt)) +
            (comment.editedAt ? ' · Edited' : '') + '</span>' +
          '<button type="button" data-comment-like class="' +
            (comment.likedByMe ? 'liked' : '') + '">Like' +
            (comment.likeCount ? ' · ' + esc(comment.likeCount) : '') + '</button>' +
          '<button type="button" data-comment-reply>Reply</button>' +
          '<button type="button" data-comment-menu aria-label="Comment options">···</button>' +
        '</div>' +
        '<div data-reply-slot></div>' +
        (replies ? '<div class="replies">' + replies + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  function findComment(list, id) {
    for (var i = 0; i < (list || []).length; i++) {
      if (String(list[i].id) === String(id)) return list[i];
      var nested = findComment(list[i].replies, id);
      if (nested) return nested;
    }
    return null;
  }

  function commentFormHtml(placeholder) {
    return '<form class="comment-form" data-comment-form>' +
      avatarHtml('small') +
      '<textarea rows="1" maxlength="2000" placeholder="' + esc(placeholder) +
        '" aria-label="' + esc(placeholder) + '"></textarea>' +
      '<button type="submit" class="btn small">Post</button>' +
    '</form>';
  }

  /* Renders the expanded comment area for a post card and wires it up.
     `detail` is a post object that includes comments. */
  function renderComments(card, post, detail) {
    var slot = $('[data-comments-slot]', card);
    var comments = Array.isArray(detail.comments) ? detail.comments : [];
    post.comments = comments;
    post.commentsLoaded = true;
    slot.innerHTML =
      '<div class="comments">' +
        '<div data-comment-list>' +
          (comments.length
            ? comments.map(commentHtml).join('')
            : '<div class="comments-loading">No comments yet. Be the first to comment.</div>') +
        '</div>' +
        commentFormHtml('Write a comment…') +
      '</div>';
    slot.hidden = false;
    wireComments(card, post, detail);
  }

  function refreshComments(card, post) {
    return apiGet('/api/feed/post', { id: post.id }).then(function (data) {
      if (data.post) {
        post.commentCount = data.post.commentCount;
        post.comments = data.post.comments;
        updateCounts(card, post);
        renderComments(card, post, data.post);
      }
    });
  }

  function wireComments(card, post, detail) {
    var slot = $('[data-comments-slot]', card);

    function submitComment(form, parentId) {
      var textarea = $('textarea', form);
      var text = textarea.value.trim();
      if (!text) return;
      var btn = $('button[type="submit"]', form);
      btn.disabled = true;
      var body = { postId: post.id, text: text };
      if (parentId) body.parentId = parentId;
      apiPost('/api/feed/comments', body).then(function () {
        return refreshComments(card, post);
      }).catch(function (err) {
        btn.disabled = false;
        toast(err.message);
      });
    }

    var mainForm = $('[data-comment-form]', slot);
    if (mainForm) {
      mainForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        submitComment(mainForm, null);
      });
    }

    $all('.comment', slot).forEach(function (el) {
      var commentId = el.getAttribute('data-comment-id');
      var comment = findComment(detail.comments, commentId);
      if (!comment) return;

      var likeBtn = $(':scope > .comment-main > .comment-meta > [data-comment-like]', el);
      if (likeBtn) {
        likeBtn.addEventListener('click', function () {
          apiPost('/api/feed/comments/like', { commentId: commentId })
            .then(function (data) {
              comment.likedByMe = !!data.liked;
              comment.likeCount = data.likeCount;
              likeBtn.classList.toggle('liked', comment.likedByMe);
              likeBtn.textContent = 'Like' +
                (comment.likeCount ? ' · ' + comment.likeCount : '');
            })
            .catch(function (err) { toast(err.message); });
        });
      }

      var replyBtn = $(':scope > .comment-main > .comment-meta > [data-comment-reply]', el);
      if (replyBtn) {
        replyBtn.addEventListener('click', function () {
          var replySlot = $(':scope > .comment-main > [data-reply-slot]', el);
          if (replySlot.innerHTML) { replySlot.innerHTML = ''; return; }
          replySlot.innerHTML = '<div class="reply-form">' +
            commentFormHtml('Write a reply…') + '</div>';
          var form = $('[data-comment-form]', replySlot);
          form.addEventListener('submit', function (ev) {
            ev.preventDefault();
            /* Reply to the top-level comment so threads stay one level deep
               unless the server already nested this comment. */
            submitComment(form, comment.parentId || comment.id);
          });
          $('textarea', form).focus();
        });
      }

      function openCommentMenu() {
        var isOwn = !!(comment.author && comment.author.isOwn);
        var items = isOwn
          ? '<button type="button" class="btn ghost" data-act="edit">Edit</button>' +
            '<button type="button" class="btn danger" data-act="delete">Delete</button>'
          : '<button type="button" class="btn danger" data-act="report">Report</button>';
        var modal = openModal(
          '<h2>Comment</h2><p>' + esc(comment.text) + '</p>' +
          '<div class="modal-actions">' +
            '<button type="button" class="btn ghost" data-close>Cancel</button>' +
            items +
          '</div>'
        );
        $all('[data-act]', modal).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var act = btn.getAttribute('data-act');
            closeModal();
            if (act === 'edit') editComment(card, post, comment);
            else if (act === 'delete') deleteComment(card, post, comment);
            else if (act === 'report') reportComment(comment);
          });
        });
      }

      var menuBtn = $(':scope > .comment-main > .comment-meta > [data-comment-menu]', el);
      if (menuBtn) menuBtn.addEventListener('click', openCommentMenu);

      /* Long-press (touch) and right-click open the same menu. */
      var bubble = $(':scope > .comment-main > .comment-bubble', el);
      if (bubble) {
        var pressTimer = null;
        bubble.addEventListener('touchstart', function () {
          pressTimer = setTimeout(openCommentMenu, 550);
        }, { passive: true });
        ['touchend', 'touchmove', 'touchcancel'].forEach(function (name) {
          bubble.addEventListener(name, function () {
            if (pressTimer) clearTimeout(pressTimer);
          }, { passive: true });
        });
        bubble.addEventListener('contextmenu', function (ev) {
          ev.preventDefault();
          openCommentMenu();
        });
      }
    });
  }

  function editComment(card, post, comment) {
    var modal = openModal(
      '<h2>Edit comment</h2>' +
      '<textarea class="text-input" rows="4" maxlength="2000" data-edit-text>' +
        esc(comment.text) + '</textarea>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Cancel</button>' +
        '<button type="button" class="btn" data-save>Save</button>' +
      '</div>'
    );
    $('[data-save]', modal).addEventListener('click', function () {
      var text = $('[data-edit-text]', modal).value.trim();
      if (!text) { toast('Comment cannot be empty.'); return; }
      apiPost('/api/feed/comments/edit', { commentId: comment.id, text: text })
        .then(function () {
          closeModal();
          return refreshComments(card, post);
        })
        .catch(function (err) { toast(err.message); });
    });
  }

  function deleteComment(card, post, comment) {
    confirmModal('Delete comment?', 'This comment will be deleted.', 'Delete', true)
      .then(function (yes) {
        if (!yes) return;
        apiPost('/api/feed/comments/delete', { commentId: comment.id })
          .then(function () { return refreshComments(card, post); })
          .catch(function (err) { toast(err.message); });
      });
  }

  function reportComment(comment) {
    confirmModal('Report comment?', 'Our team will review this comment.', 'Report', false)
      .then(function (yes) {
        if (!yes) return;
        apiPost('/api/feed/comments/report', { commentId: comment.id })
          .then(function () { toast('Thanks. The comment has been reported.'); })
          .catch(function (err) { toast(err.message); });
      });
  }

  /* ---------- posts ---------- */

  function countsText(post) {
    var parts = [];
    if (post.likeCount) parts.push(post.likeCount + (post.likeCount === 1 ? ' like' : ' likes'));
    if (post.commentCount) {
      parts.push(post.commentCount + (post.commentCount === 1 ? ' comment' : ' comments'));
    }
    if (post.shareCount) parts.push(post.shareCount + (post.shareCount === 1 ? ' share' : ' shares'));
    return parts.join(' · ');
  }

  function updateCounts(card, post) {
    var el = $('[data-counts]', card);
    if (el) el.textContent = countsText(post);
  }

  function sharedHtml(shared) {
    if (!shared) return '';
    if (shared.deleted) {
      return '<div class="shared-card"><div class="shared-deleted">' +
        'This post is no longer available.</div></div>';
    }
    var author = shared.author || {};
    return '<div class="shared-card">' +
      '<a class="post-author" href="' + profileUrl(author.id) + '">' +
        esc(author.name || 'Stranger') + '</a>' +
      '<div class="post-meta">' + esc(timeAgo(shared.createdAt)) + '</div>' +
      (shared.text ? '<div class="post-text">' + esc(shared.text) + '</div>' : '') +
    '</div>';
  }

  function postCardHtml(post) {
    var author = post.author || {};
    return '<article class="card post" data-post-id="' + esc(post.id) + '">' +
      '<div class="post-head">' +
        avatarHtml('') +
        '<div class="post-head-main">' +
          '<a class="post-author" href="' + profileUrl(author.id) + '">' +
            esc(author.name || 'Stranger') + '</a>' +
          '<div class="post-meta">' + esc(timeAgo(post.createdAt)) +
            (post.editedAt ? ' · Edited' : '') +
            ' · <span data-privacy-label>' + esc(privacyLabel(post.privacy)) + '</span></div>' +
        '</div>' +
        '<button type="button" class="dots-btn" data-menu-btn aria-label="Post options">' +
          ICON.dots + '</button>' +
      '</div>' +
      (post.text ? '<div class="post-text" data-post-text>' + esc(post.text) + '</div>' : '') +
      sharedHtml(post.sharedFrom) +
      '<div class="post-counts" data-counts>' + esc(countsText(post)) + '</div>' +
      '<div class="post-actions">' +
        '<button type="button" class="post-action' + (post.likedByMe ? ' liked' : '') +
          '" data-like>' + ICON.like + '<span>Like</span></button>' +
        '<button type="button" class="post-action" data-comment-toggle>' +
          ICON.comment + '<span>Comment</span></button>' +
        '<button type="button" class="post-action" data-share>' +
          ICON.share + '<span>Share</span></button>' +
      '</div>' +
      '<div data-comments-slot hidden></div>' +
    '</article>';
  }

  function copyPostLink(post) {
    /* Backend URL: preview crawlers get og:title/og:description with
       the author and post text; a human browser is redirected to
       /feed/post/?id=... (see backend feed.js handleSharePreview). */
    var url = API_BASE + '/feed/post/' + encodeURIComponent(post.id);
    function done() { toast('Link copied.'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); });
    } else {
      fallbackCopy(url);
      done();
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    ta.remove();
  }

  function editPost(card, post) {
    var modal = openModal(
      '<h2>Edit post</h2>' +
      '<textarea class="text-input" rows="5" maxlength="5000" data-edit-text>' +
        esc(post.text || '') + '</textarea>' +
      '<p class="note">Who can see this post?</p>' +
      '<select class="privacy-select" data-edit-privacy aria-label="Privacy">' +
        privacyOptions(post.privacy) + '</select>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Cancel</button>' +
        '<button type="button" class="btn" data-save>Save</button>' +
      '</div>'
    );
    $('[data-save]', modal).addEventListener('click', function () {
      var text = $('[data-edit-text]', modal).value.trim();
      var privacy = $('[data-edit-privacy]', modal).value;
      if (!text && !post.sharedFrom) { toast('Post cannot be empty.'); return; }
      apiPost('/api/feed/posts/edit', { postId: post.id, text: text, privacy: privacy })
        .then(function (data) {
          closeModal();
          if (data.post) Object.assign(post, data.post);
          else { post.text = text; post.privacy = privacy; post.editedAt = new Date().toISOString(); }
          replaceCard(card, post);
          toast('Post updated.');
        })
        .catch(function (err) { toast(err.message); });
    });
  }

  function replaceCard(card, post, expandComments) {
    var wrapper = document.createElement('div');
    wrapper.innerHTML = postCardHtml(post);
    var fresh = wrapper.firstChild;
    card.replaceWith(fresh);
    wirePostCard(fresh, post);
    if (expandComments && post.commentsLoaded) renderComments(fresh, post, post);
    return fresh;
  }

  function openPostMenu(card, post) {
    var existing = $('.menu', card);
    closeMenus();
    if (existing) return;
    var isOwn = !!(post.author && post.author.isOwn);
    var menu = document.createElement('div');
    menu.className = 'menu';
    menu.innerHTML = isOwn
      ? '<button type="button" class="menu-item" data-act="edit">Edit post</button>' +
        '<button type="button" class="menu-item" data-act="copy">Copy link</button>' +
        '<button type="button" class="menu-item danger" data-act="delete">Delete post</button>' +
        '<div class="menu-divider"></div>' +
        '<div class="menu-label">Privacy</div>' +
        '<div class="menu-privacy"><select class="privacy-select" data-menu-privacy ' +
          'aria-label="Privacy">' + privacyOptions(post.privacy) + '</select></div>'
      : '<button type="button" class="menu-item" data-act="copy">Copy link</button>' +
        '<button type="button" class="menu-item danger" data-act="report">Report post</button>';
    card.appendChild(menu);

    var privacySelect = $('[data-menu-privacy]', menu);
    if (privacySelect) {
      privacySelect.addEventListener('change', function () {
        var privacy = privacySelect.value;
        apiPost('/api/feed/posts/edit', {
          postId: post.id, text: post.text || '', privacy: privacy
        }).then(function () {
          post.privacy = privacy;
          var label = $('[data-privacy-label]', card);
          if (label) label.textContent = privacyLabel(privacy);
          closeMenus();
          toast('Privacy updated.');
        }).catch(function (err) {
          privacySelect.value = privacyValue(post.privacy);
          toast(err.message);
        });
      });
    }

    $all('[data-act]', menu).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.getAttribute('data-act');
        closeMenus();
        if (act === 'edit') editPost(card, post);
        else if (act === 'copy') copyPostLink(post);
        else if (act === 'delete') {
          confirmModal('Delete post?', 'This post will be deleted.', 'Delete', true)
            .then(function (yes) {
              if (!yes) return;
              apiPost('/api/feed/posts/delete', { postId: post.id })
                .then(function () {
                  card.remove();
                  toast('Post deleted.');
                  if (page === 'post') location.href = '/feed/';
                })
                .catch(function (err) { toast(err.message); });
            });
        } else if (act === 'report') {
          confirmModal('Report post?', 'Our team will review this post.', 'Report', false)
            .then(function (yes) {
              if (!yes) return;
              apiPost('/api/feed/posts/report', { postId: post.id })
                .then(function () { toast('Thanks. The post has been reported.'); })
                .catch(function (err) { toast(err.message); });
            });
        }
      });
    });
  }

  function sharePost(post) {
    var modal = openModal(
      '<h2>Share post</h2>' +
      '<p>Share this post to your profile?</p>' +
      '<p class="note">Who can see your share?</p>' +
      '<select class="privacy-select" data-share-privacy aria-label="Privacy">' +
        privacyOptions('public') + '</select>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Cancel</button>' +
        '<button type="button" class="btn" data-share-confirm>Share</button>' +
      '</div>'
    );
    $('[data-share-confirm]', modal).addEventListener('click', function () {
      var privacy = $('[data-share-privacy]', modal).value;
      apiPost('/api/feed/posts/share', { postId: post.id, privacy: privacy })
        .then(function () {
          closeModal();
          toast('Post shared to your profile.');
        })
        .catch(function (err) { toast(err.message); });
    });
  }

  function wirePostCard(card, post) {
    $('[data-menu-btn]', card).addEventListener('click', function (ev) {
      ev.stopPropagation();
      openPostMenu(card, post);
    });

    var likeBtn = $('[data-like]', card);
    likeBtn.addEventListener('click', function () {
      apiPost('/api/feed/posts/like', { postId: post.id })
        .then(function (data) {
          post.likedByMe = !!data.liked;
          post.likeCount = data.likeCount;
          likeBtn.classList.toggle('liked', post.likedByMe);
          updateCounts(card, post);
        })
        .catch(function (err) { toast(err.message); });
    });

    var slot = $('[data-comments-slot]', card);
    $('[data-comment-toggle]', card).addEventListener('click', function () {
      if (!slot.hidden) { slot.hidden = true; return; }
      /* List endpoints (Home/Profile) send comments:null until the
         post detail is fetched; only a loaded list may be reused. */
      if (post.commentsLoaded && Array.isArray(post.comments)) {
        renderComments(card, post, post); return;
      }
      slot.hidden = false;
      slot.innerHTML = '<div class="comments"><div class="comments-loading">' +
        'Loading comments…</div></div>';
      apiGet('/api/feed/post', { id: post.id })
        .then(function (data) {
          if (data.post) {
            post.commentCount = data.post.commentCount;
            post.comments = data.post.comments;
            updateCounts(card, post);
            renderComments(card, post, data.post);
          }
        })
        .catch(function (err) {
          slot.innerHTML = '<div class="comments"><div class="comments-loading">' +
            esc(err.message) + '</div></div>';
        });
    });

    $('[data-share]', card).addEventListener('click', function () { sharePost(post); });
  }

  function renderPostList(container, posts, emptyText) {
    if (!posts || !posts.length) {
      container.innerHTML = '<div class="empty">' + esc(emptyText) + '</div>';
      return;
    }
    container.innerHTML = posts.map(postCardHtml).join('');
    $all('.post', container).forEach(function (card, i) {
      wirePostCard(card, posts[i]);
    });
  }

  /* ---------- home ---------- */

  function composerHtml() {
    return '<section class="card composer" data-composer>' +
      '<div class="composer-row">' + avatarHtml('') +
        '<textarea rows="1" maxlength="5000" data-composer-text ' +
          'placeholder="What\'s on your mind?" aria-label="What\'s on your mind?"></textarea>' +
      '</div>' +
      '<div class="composer-actions">' +
        '<label class="composer-privacy">Who can see this?' +
          '<select class="privacy-select" data-composer-privacy aria-label="Privacy">' +
            privacyOptions('public') + '</select></label>' +
        '<button type="button" class="btn" data-composer-post disabled>Post</button>' +
      '</div>' +
    '</section>';
  }

  function wireComposer(root, onPosted) {
    var composer = $('[data-composer]', root);
    if (!composer) return;
    var textarea = $('[data-composer-text]', composer);
    var postBtn = $('[data-composer-post]', composer);
    textarea.addEventListener('focus', function () {
      composer.classList.add('expanded');
      textarea.rows = 4;
    });
    textarea.addEventListener('input', function () {
      composer.classList.add('expanded');
      postBtn.disabled = !textarea.value.trim();
    });
    postBtn.addEventListener('click', function () {
      var text = textarea.value.trim();
      if (!text) return;
      postBtn.disabled = true;
      apiPost('/api/feed/posts', {
        text: text,
        privacy: $('[data-composer-privacy]', composer).value
      }).then(function (data) {
        textarea.value = '';
        textarea.rows = 1;
        composer.classList.remove('expanded');
        toast('Posted.');
        if (data.post && onPosted) onPosted(data.post);
      }).catch(function (err) {
        postBtn.disabled = false;
        toast(err.message);
      });
    });
  }

  function renderHome(data) {
    setBadge(data.unread);
    app.innerHTML = composerHtml() + '<div data-post-list></div>';
    var list = $('[data-post-list]', app);
    var posts = data.posts || [];
    renderPostList(list, posts,
      'No posts yet. Write the first post, or add friends to see their posts here.');
    wireComposer(app, function (post) {
      posts.unshift(post);
      renderPostList(list, posts, '');
    });
  }

  /* ---------- friends ---------- */

  function personRowHtml(person, subText, actionsHtml) {
    return '<div class="person-row" data-person-id="' + esc(person.id) + '">' +
      avatarHtml('') +
      '<div class="person-main">' +
        '<a class="person-name" href="' + profileUrl(person.id) + '">' +
          esc(person.name || 'Stranger') + '</a>' +
        (subText ? '<div class="person-sub">' + esc(subText) + '</div>' : '') +
      '</div>' +
      '<div class="person-actions">' + actionsHtml + '</div>' +
    '</div>';
  }

  function respondToRequest(requestId, accept) {
    return apiPost('/api/feed/friends/respond', { requestId: requestId, accept: accept });
  }

  function renderFriends(data) {
    setBadge(data.unread);
    var requests = data.requests || [];
    var suggestions = data.suggestions || [];
    var html = '<h2 class="section-title">Friend requests</h2>';
    if (requests.length) {
      html += '<section class="card" data-requests>' + requests.map(function (req) {
        return '<div data-request-id="' + esc(req.id) + '">' +
          personRowHtml(req.from || {}, req.at ? timeAgo(req.at) : '',
            '<button type="button" class="btn small" data-confirm>Confirm</button>' +
            '<button type="button" class="btn small ghost" data-delete>Delete</button>') +
        '</div>';
      }).join('') + '</section>';
    } else {
      html += '<div class="empty">No friend requests right now.</div>';
    }
    html += '<h2 class="section-title">People you may know</h2>';
    if (suggestions.length) {
      html += '<section class="card" data-suggestions>' + suggestions.map(function (person) {
        var sub = person.mutualCount
          ? person.mutualCount + (person.mutualCount === 1 ? ' mutual friend' : ' mutual friends')
          : '';
        return personRowHtml(person, sub,
          '<button type="button" class="btn small" data-add>Add friend</button>');
      }).join('') + '</section>';
    } else {
      html += '<div class="empty">No suggestions right now.</div>';
    }
    app.innerHTML = html;

    $all('[data-request-id]', app).forEach(function (row) {
      var requestId = row.getAttribute('data-request-id');
      $('[data-confirm]', row).addEventListener('click', function () {
        respondToRequest(requestId, true)
          .then(function () { row.remove(); toast('Friend request confirmed.'); })
          .catch(function (err) { toast(err.message); });
      });
      $('[data-delete]', row).addEventListener('click', function () {
        respondToRequest(requestId, false)
          .then(function () { row.remove(); toast('Friend request deleted.'); })
          .catch(function (err) { toast(err.message); });
      });
    });

    $all('[data-suggestions] .person-row', app).forEach(function (row) {
      var profileId = row.getAttribute('data-person-id');
      var btn = $('[data-add]', row);
      btn.addEventListener('click', function () {
        btn.disabled = true;
        apiPost('/api/feed/friends/request', { profileId: profileId })
          .then(function () {
            btn.textContent = 'Request sent';
            toast('Friend request sent.');
          })
          .catch(function (err) {
            btn.disabled = false;
            toast(err.message);
          });
      });
    });
  }

  /* ---------- notifications ---------- */

  function renderNotifications(data) {
    /* Loading this page marks notifications read on the server; the unread
       count in the response is from before that, so clear the badge. */
    setBadge(0);
    var notifications = data.notifications || [];
    if (!notifications.length) {
      app.innerHTML = '<div class="empty">No notifications yet.</div>';
      return;
    }
    app.innerHTML = '<section class="card">' + notifications.map(function (n) {
      var actor = n.actor || null;
      var text = String(n.text || '');
      var textHtml;
      if (actor && actor.name && text.indexOf(actor.name) === 0) {
        textHtml = '<a href="' + profileUrl(actor.id) + '">' + esc(actor.name) + '</a>' +
          esc(text.slice(actor.name.length));
      } else if (actor) {
        /* Stored text may carry the actor's old auto name
           ("Stranger 05 commented...") from before they set a custom
           name; show only the current name, never both. */
        var rest = text.replace(/^Stranger \d+\s+/, '');
        textHtml = '<a href="' + profileUrl(actor.id) + '">' +
          esc(actor.name || 'Stranger') + '</a> ' + esc(rest);
      } else {
        textHtml = esc(text);
      }
      var actions = '';
      if (n.type === 'friend_request' && n.requestId) {
        actions = '<div class="notif-actions" data-request-id="' + esc(n.requestId) + '">' +
          '<button type="button" class="btn small" data-confirm>Confirm</button>' +
          '<button type="button" class="btn small ghost" data-delete>Delete</button></div>';
      } else if (n.postId) {
        actions = '<div class="notif-actions"><a class="btn small secondary" href="' +
          postUrl(n.postId) + '">View post</a></div>';
      }
      return '<div class="notif-row' + (n.read ? '' : ' unread') + '">' +
        avatarHtml('') +
        '<div class="notif-main">' +
          '<div class="notif-text">' + textHtml + '</div>' +
          '<div class="notif-time">' + esc(timeAgo(n.at)) + '</div>' +
          actions +
        '</div>' +
        (n.read ? '' : '<span class="unread-dot" aria-label="Unread"></span>') +
      '</div>';
    }).join('') + '</section>';

    $all('[data-request-id]', app).forEach(function (row) {
      var requestId = row.getAttribute('data-request-id');
      $('[data-confirm]', row).addEventListener('click', function () {
        respondToRequest(requestId, true)
          .then(function () { toast('Friend request confirmed.'); loadPage(); })
          .catch(function (err) { toast(err.message); });
      });
      $('[data-delete]', row).addEventListener('click', function () {
        respondToRequest(requestId, false)
          .then(function () { toast('Friend request deleted.'); loadPage(); })
          .catch(function (err) { toast(err.message); });
      });
    });
  }

  /* ---------- profile ---------- */

  function peopleListModal(title, people) {
    var body = (people && people.length)
      ? people.map(function (person) { return personRowHtml(person, '', ''); }).join('')
      : '<p>No one here yet.</p>';
    openModal('<h2>' + esc(title) + '</h2>' + body +
      '<div class="modal-actions"><button type="button" class="btn ghost" data-close>Close</button></div>');
  }

  function editNameModal(profile) {
    var next = profile.nextNameChangeAt;
    var nextNote = (next && Date.parse(next) > Date.now())
      ? ' You can change it again on ' + fmtDate(next) + '.'
      : '';
    var modal = openModal(
      '<h2>Edit name</h2>' +
      '<input class="text-input" type="text" maxlength="40" data-name-input ' +
        'placeholder="Your Feed name" value="' + esc(profile.customName || '') + '">' +
      '<p class="note">This name is only for the Feed. It is not shown in chat. ' +
        'You can change your name once a month.' + esc(nextNote) +
        ' Leave it empty to go back to your Stranger name.</p>' +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Cancel</button>' +
        '<button type="button" class="btn" data-save-name>Save</button>' +
      '</div>'
    );
    $('[data-save-name]', modal).addEventListener('click', function () {
      var name = $('[data-name-input]', modal).value.trim();
      apiPost('/api/feed/profile/name', { name: name })
        .then(function () {
          closeModal();
          toast('Name updated.');
          loadPage();
        })
        .catch(function (err) { toast(err.message); });
    });
  }

  function profileActionsHtml(profile) {
    if (profile.isOwn || profile.relation === 'self') {
      return '<button type="button" class="btn" data-edit-name>Edit name</button>';
    }
    switch (profile.relation) {
      case 'friends':
        return '<button type="button" class="btn secondary" disabled>Friends</button>' +
          '<button type="button" class="btn ghost" data-remove-friend>Remove friend</button>';
      case 'following':
        return '<button type="button" class="btn secondary" disabled>Following</button>' +
          '<button type="button" class="btn ghost" data-unfollow>Unfollow</button>';
      case 'request-sent':
        return '<button type="button" class="btn secondary" disabled>Request sent</button>';
      case 'request-received':
        return '<span data-request-actions>' +
          '<button type="button" class="btn" data-confirm-request disabled>Confirm</button> ' +
          '<button type="button" class="btn ghost" data-delete-request disabled>Delete</button></span>';
      case 'follower':
        return '<button type="button" class="btn" data-add-friend>Add friend</button>';
      default:
        return '<button type="button" class="btn" data-add-friend>Add friend</button>';
    }
  }

  function renderProfile(data) {
    setBadge(data.unread);
    var profile = data.profile || {};
    var posts = data.posts || [];
    var relationNote = profile.relation === 'follower'
      ? '<p class="profile-note">This person follows you.</p>' : '';
    app.innerHTML =
      '<section class="card profile-head">' +
        avatarHtml('big') +
        '<div class="profile-name">' + esc(profile.name || 'Stranger') + '</div>' +
        '<p class="profile-note">This name is only for the Feed. It is not shown in chat.</p>' +
        relationNote +
        '<div class="profile-actions">' + profileActionsHtml(profile) + '</div>' +
        '<div class="profile-counts">' +
          '<button type="button" class="count-btn" data-count="friends">' +
            '<span class="num">' + esc(profile.friendsCount || 0) + '</span>' +
            '<span class="lbl">Friends</span></button>' +
          '<button type="button" class="count-btn" data-count="followers">' +
            '<span class="num">' + esc(profile.followersCount || 0) + '</span>' +
            '<span class="lbl">Followers</span></button>' +
          '<button type="button" class="count-btn" data-count="following">' +
            '<span class="num">' + esc(profile.followingCount || 0) + '</span>' +
            '<span class="lbl">Following</span></button>' +
        '</div>' +
      '</section>' +
      '<h2 class="section-title">Posts</h2>' +
      '<div data-post-list></div>';
    renderPostList($('[data-post-list]', app), posts,
      profile.isOwn ? 'You have not posted yet.' : 'No posts to show.');

    $all('[data-count]', app).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-count');
        var titles = { friends: 'Friends', followers: 'Followers', following: 'Following' };
        peopleListModal(titles[kind], profile[kind] || []);
      });
    });

    var editBtn = $('[data-edit-name]', app);
    if (editBtn) editBtn.addEventListener('click', function () { editNameModal(profile); });

    var addBtn = $('[data-add-friend]', app);
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        addBtn.disabled = true;
        apiPost('/api/feed/friends/request', { profileId: profile.id })
          .then(function () { toast('Friend request sent.'); loadPage(); })
          .catch(function (err) { addBtn.disabled = false; toast(err.message); });
      });
    }

    var removeBtn = $('[data-remove-friend]', app);
    if (removeBtn) {
      removeBtn.addEventListener('click', function () {
        confirmModal('Remove friend?',
          'You will no longer be friends with ' + (profile.name || 'this person') + '.',
          'Remove', true).then(function (yes) {
          if (!yes) return;
          apiPost('/api/feed/friends/remove', { profileId: profile.id })
            .then(function () { toast('Friend removed.'); loadPage(); })
            .catch(function (err) { toast(err.message); });
        });
      });
    }

    var unfollowBtn = $('[data-unfollow]', app);
    if (unfollowBtn) {
      unfollowBtn.addEventListener('click', function () {
        apiPost('/api/feed/follow/remove', { profileId: profile.id })
          .then(function () { toast('Unfollowed.'); loadPage(); })
          .catch(function (err) { toast(err.message); });
      });
    }

    if (profile.relation === 'request-received') {
      /* The profile response has no request id, so find the pending
         request from this person in the friends list. */
      apiGet('/api/feed/friends').then(function (friendsData) {
        var match = (friendsData.requests || []).filter(function (req) {
          return req.from && String(req.from.id) === String(profile.id);
        })[0];
        var confirmBtn = $('[data-confirm-request]', app);
        var deleteBtn = $('[data-delete-request]', app);
        if (!match || !confirmBtn) return;
        confirmBtn.disabled = false;
        deleteBtn.disabled = false;
        confirmBtn.addEventListener('click', function () {
          respondToRequest(match.id, true)
            .then(function () { toast('Friend request confirmed.'); loadPage(); })
            .catch(function (err) { toast(err.message); });
        });
        deleteBtn.addEventListener('click', function () {
          respondToRequest(match.id, false)
            .then(function () { toast('Friend request deleted.'); loadPage(); })
            .catch(function (err) { toast(err.message); });
        });
      }).catch(function () { /* buttons stay disabled */ });
    }
  }

  /* ---------- single post ---------- */

  function renderPostPage(data) {
    setBadge(data.unread);
    var post = data.post;
    if (!post) {
      app.innerHTML = '<div class="empty">This post is no longer available.</div>';
      return;
    }
    app.innerHTML = '<div data-post-list></div>';
    var list = $('[data-post-list]', app);
    list.innerHTML = postCardHtml(post);
    var card = $('.post', list);
    wirePostCard(card, post);
    if (Array.isArray(post.comments)) renderComments(card, post, post);
  }

  /* ---------- enforcement / turned off ---------- */

  function enforcementHtml(enforcement) {
    var permanent = !!enforcement.permanent;
    var untilText = permanent
      ? 'This is permanent.'
      : (enforcement.until
          ? 'This ends on ' + fmtDateTime(enforcement.until) + '.'
          : '');
    var title = permanent
      ? 'You are banned from the Feed'
      : 'You are suspended from the Feed';
    var html = '<section class="card enforcement">' +
      '<h2>' + esc(title) + '</h2>' +
      '<p>You cannot post, comment or use Feed features right now. ' +
        'You can still read your notifications.</p>' +
      '<div class="reason"><strong>' +
        esc(enforcement.reasonTitle || 'Rule violation') + '</strong>' +
        esc(enforcement.reasonText || '') + '</div>' +
      (untilText ? '<p>' + esc(untilText) + '</p>' : '') +
      '<p><a class="btn secondary" href="/feed/notifications/">View notifications</a></p>';
    if (enforcement.appealStatus) {
      html += '<div class="appeal-status">Appeal status: ' +
        esc(enforcement.appealStatus) + '</div>';
    }
    if (permanent && enforcement.appealStatus !== 'pending') {
      html += '<form class="appeal-form" data-appeal-form>' +
        '<label for="appealText">Appeal this ban</label>' +
        '<textarea class="text-input" id="appealText" rows="4" maxlength="2000" ' +
          'placeholder="Explain why this ban should be lifted…"></textarea>' +
        '<button type="submit" class="btn">Send appeal</button>' +
      '</form>';
    }
    return html + '</section>';
  }

  function wireAppeal(enforcement) {
    var form = $('[data-appeal-form]', app);
    if (!form) return;
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var text = $('textarea', form).value.trim();
      if (!text) { toast('Write something for your appeal first.'); return; }
      var btn = $('button[type="submit"]', form);
      btn.disabled = true;
      apiPost('/appeal', { banId: enforcement.banId, text: text })
        .then(function () {
          toast('Appeal sent.');
          boot();
        })
        .catch(function (err) {
          btn.disabled = false;
          toast(err.message);
        });
    });
  }

  /* ---------- loading / errors / boot ---------- */

  function showLoading() {
    app.innerHTML = '<div class="state-card">' +
      '<div class="spinner" aria-hidden="true"></div>' +
      '<h2>Connecting…</h2>' +
      '<p data-loading-note>Loading the Feed.</p>' +
      '<button type="button" class="btn ghost" data-retry hidden>Retry</button>' +
    '</div>';
    $('[data-retry]', app).addEventListener('click', boot);
    setTimeout(function () {
      var note = $('[data-loading-note]', app);
      var retry = $('[data-retry]', app);
      if (note) {
        note.textContent = 'The server may be waking up. This can take up to a minute.';
      }
      if (retry) retry.hidden = false;
    }, 8000);
  }

  function showError(message) {
    app.innerHTML = '<div class="state-card">' +
      '<h2>Could not load the Feed</h2>' +
      '<p>' + esc(message) + '</p>' +
      '<button type="button" class="btn" data-retry>Retry</button>' +
    '</div>';
    $('[data-retry]', app).addEventListener('click', boot);
  }

  function loadPage() {
    var request;
    if (page === 'friends') request = apiGet('/api/feed/friends').then(renderFriends);
    else if (page === 'notifications') {
      request = apiGet('/api/feed/notifications').then(renderNotifications);
    } else if (page === 'profile') {
      var profileId = new URLSearchParams(location.search).get('id');
      request = apiGet('/api/feed/profile', profileId ? { id: profileId } : null)
        .then(renderProfile);
    } else if (page === 'post') {
      var postId = new URLSearchParams(location.search).get('id');
      if (!postId) {
        app.innerHTML = '<div class="empty">This post is no longer available.</div>';
        return Promise.resolve();
      }
      request = apiGet('/api/feed/post', { id: postId }).then(renderPostPage);
    } else {
      request = apiGet('/api/feed/home').then(renderHome);
    }
    return request.catch(function (err) { showError(err.message); });
  }


  /* Desktop (>=1421px) right-hand Suggestions panel, per the approved
     demo. Created only on wide screens; phones never fetch or see it. */
  function loadDesktopSuggestions() {
    if (!window.matchMedia || !window.matchMedia('(min-width:1421px)').matches) return;
    if (document.querySelector('.desktop-suggestions')) return;
    var aside = document.createElement('aside');
    aside.className = 'desktop-suggestions';
    aside.setAttribute('aria-label', 'Suggestions');
    aside.innerHTML = '<h2>Suggestions</h2><p class="empty-note">Loading…</p>';
    document.body.appendChild(aside);
    apiGet('/api/feed/friends').then(function (data) {
      var suggestions = (data.suggestions || []).slice(0, 6);
      if (!suggestions.length) {
        aside.innerHTML = '<h2>Suggestions</h2>' +
          '<p class="empty-note">No suggestions right now.</p>';
        return;
      }
      aside.innerHTML = '<h2>Suggestions</h2>' + suggestions.map(function (person) {
        return personRowHtml(person, '',
          '<button type="button" class="btn small" data-add>Add friend</button>');
      }).join('');
      $all('.person-row', aside).forEach(function (row) {
        var profileId = row.getAttribute('data-person-id');
        var btn = $('[data-add]', row);
        btn.addEventListener('click', function () {
          btn.disabled = true;
          apiPost('/api/feed/friends/request', { profileId: profileId })
            .then(function () {
              btn.textContent = 'Request sent';
              toast('Friend request sent.');
            })
            .catch(function (err) {
              btn.disabled = false;
              toast(err.message);
            });
        });
      });
    }).catch(function () {
      aside.innerHTML = '<h2>Suggestions</h2>' +
        '<p class="empty-note">No suggestions right now.</p>';
    });
  }

  function boot() {
    showLoading();
    apiGet('/api/feed/me').then(function (data) {
      me = data;
      setBadge(data.unread);
      if (data.enabled === false) {
        app.innerHTML = '<div class="state-card"><h2>Feed</h2>' +
          '<p>Feed is turned off right now.</p></div>';
        return;
      }
      var enforcement = data.enforcement || null;
      if (enforcement && page !== 'notifications') {
        app.innerHTML = enforcementHtml(enforcement);
        wireAppeal(enforcement);
        return;
      }
      return loadPage().then(function () {
        loadDesktopSuggestions();
        if (enforcement && page === 'notifications') {
          var banner = document.createElement('div');
          banner.className = 'banner';
          banner.innerHTML = '<strong>' +
            esc(enforcement.permanent
              ? 'You are banned from the Feed'
              : 'You are suspended from the Feed') + '</strong>' +
            esc(enforcement.reasonTitle || '') +
            (enforcement.until && !enforcement.permanent
              ? ' This ends on ' + esc(fmtDateTime(enforcement.until)) + '.'
              : '');
          app.insertBefore(banner, app.firstChild);
        }
      });
    }).catch(function (err) {
      showError(err.message);
    });
  }

  setupChrome();
  boot();
})();
