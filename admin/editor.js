'use strict';

(() => {
  const $ = (selector, context = document) => context.querySelector(selector);
  const list = $('#post-list');
  const form = $('#post-form');
  const blocks = $('#body-blocks');
  const status = $('#status');
  const saveButton = $('#save-post');
  const preview = $('#preview');
  let posts = [];
  let currentId = null;
  let activeEditor = null;

  const allowedTags = new Set([
    'B', 'BLOCKQUOTE', 'BR', 'DIV', 'EM', 'I', 'LI', 'OL', 'P', 'S',
    'STRONG', 'SUB', 'SUP', 'U', 'UL',
  ]);

  function cleanHtml(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const clean = node => {
      for (const child of [...node.childNodes]) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          if (!allowedTags.has(child.tagName)) {
            child.replaceWith(...child.childNodes);
          } else {
            [...child.attributes].forEach(attribute => child.removeAttribute(attribute.name));
            clean(child);
          }
        } else if (child.nodeType !== Node.TEXT_NODE) {
          child.remove();
        }
      }
    };
    clean(template.content);
    return template.innerHTML;
  }

  async function api(url, options = {}) {
    const response = await fetch(url, options);
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
    return result;
  }

  function showStatus(message, kind = '') {
    status.textContent = message;
    status.className = `status${kind ? ` is-${kind}` : ''}`;
  }

  function titleFor(post) {
    return post.title?.hi || post.title?.en || 'Untitled post';
  }

  function renderList() {
    const query = $('#search-posts').value.trim().toLocaleLowerCase();
    list.replaceChildren();
    const matches = posts.filter(post =>
      `${post.title?.hi || ''} ${post.title?.en || ''} ${post.tags?.join(' ') || ''}`
        .toLocaleLowerCase().includes(query)
    );
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'preview-placeholder';
      empty.textContent = posts.length ? 'No matching posts.' : 'No posts yet.';
      list.append(empty);
      return;
    }
    matches.forEach(post => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `post-choice${post.id === currentId ? ' is-active' : ''}`;
      const title = document.createElement('strong');
      title.textContent = titleFor(post);
      const date = document.createElement('span');
      date.textContent = `${post.date || ''} · ${post.id}`;
      button.append(title, date);
      button.addEventListener('click', () => openPost(post.id));
      list.append(button);
    });
  }

  function makeTextField(lang, label, value = '') {
    const wrapper = document.createElement('div');
    wrapper.className = 'language-field';
    const caption = document.createElement('label');
    caption.textContent = label;
    const editor = document.createElement('div');
    editor.className = 'rich-editor';
    editor.contentEditable = 'true';
    editor.dataset.lang = lang;
    editor.dataset.placeholder = lang === 'hi' ? 'यहाँ लिखें…' : 'Write here…';
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-multiline', 'true');
    editor.innerHTML = cleanHtml(value);
    editor.addEventListener('focus', () => { activeEditor = editor; });
    editor.addEventListener('input', updatePreview);
    wrapper.append(caption, editor);
    return wrapper;
  }

  function addBlock(type, value = {}) {
    const card = document.createElement('section');
    card.className = 'body-block';
    card.dataset.type = type;
    const header = document.createElement('div');
    header.className = 'block-head';
    const label = document.createElement('strong');
    label.textContent = type === 'image' ? 'Picture' : type === 'heading' ? 'Section heading' : 'Paragraph';
    const tools = document.createElement('div');
    tools.className = 'block-tools';
    const up = document.createElement('button');
    up.type = 'button';
    up.textContent = '↑';
    up.title = 'Move block up';
    up.addEventListener('click', () => {
      if (card.previousElementSibling) blocks.insertBefore(card, card.previousElementSibling);
      updatePreview();
    });
    const down = document.createElement('button');
    down.type = 'button';
    down.textContent = '↓';
    down.title = 'Move block down';
    down.addEventListener('click', () => {
      if (card.nextElementSibling) blocks.insertBefore(card.nextElementSibling, card);
      updatePreview();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => { card.remove(); updatePreview(); });
    tools.append(up, down, remove);
    header.append(label, tools);
    card.append(header);

    if (type === 'image') {
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = 'image/jpeg,image/png,image/gif,image/webp';
      file.className = 'image-file';
      file.setAttribute('aria-label', 'Choose picture');
      const image = document.createElement('img');
      image.className = 'block-image';
      image.alt = 'Selected post picture';
      image.hidden = true;
      const pathField = document.createElement('input');
      pathField.type = 'hidden';
      pathField.className = 'image-path';
      pathField.value = value.src || '';
      if (pathField.value) {
        image.src = `/${pathField.value}`;
        image.hidden = false;
      }
      file.addEventListener('change', async () => {
        if (!file.files[0]) return;
        try {
          showStatus('Uploading picture…');
          const uploaded = await uploadImage(file.files[0]);
          pathField.value = uploaded.path;
          image.src = `/${uploaded.path}`;
          image.hidden = false;
          showStatus('Picture uploaded.', 'success');
          updatePreview();
        } catch (error) {
          showStatus(error.message, 'error');
        }
      });
      card.append(file, image, pathField);
      const captions = document.createElement('div');
      captions.className = 'language-fields';
      ['hi', 'en'].forEach(lang => {
        const wrapper = document.createElement('label');
        wrapper.textContent = lang === 'hi' ? 'Caption (Hindi)' : 'Caption (English)';
        const input = document.createElement('input');
        input.className = `caption-${lang}`;
        input.value = value.caption?.[lang] || '';
        input.addEventListener('input', updatePreview);
        wrapper.append(input);
        captions.append(wrapper);
      });
      card.append(captions);
    } else {
      const fields = document.createElement('div');
      fields.className = 'language-fields';
      fields.append(
        makeTextField('hi', type === 'heading' ? 'Heading (Hindi)' : 'Hindi', value.text?.hi || ''),
        makeTextField('en', type === 'heading' ? 'Heading (English)' : 'English', value.text?.en || ''),
      );
      card.append(fields);
    }
    blocks.append(card);
    updatePreview();
  }

  function blockData(card) {
    const type = card.dataset.type;
    if (type === 'image') {
      return {
        type,
        src: $('.image-path', card).value,
        caption: {
          hi: $('.caption-hi', card).value.trim(),
          en: $('.caption-en', card).value.trim(),
        },
      };
    }
    return {
      type,
      text: {
        hi: cleanHtml($('.rich-editor[data-lang="hi"]', card).innerHTML),
        en: cleanHtml($('.rich-editor[data-lang="en"]', card).innerHTML),
      },
    };
  }

  function postData() {
    const body = [...blocks.children].map(blockData);
    return {
      id: $('#post-id').value.trim(),
      date: $('#post-date').value,
      tags: $('#tags').value.split(',').map(tag => tag.trim()).filter(Boolean),
      title: { hi: $('#title-hi').value.trim(), en: $('#title-en').value.trim() },
      image: $('#cover-preview').dataset.path || '',
      excerpt: { hi: $('#excerpt-hi').value.trim(), en: $('#excerpt-en').value.trim() },
      body,
    };
  }

  function updatePreview() {
    if (form.hidden) return;
    const post = postData();
    preview.replaceChildren();
    if (post.image) {
      const cover = document.createElement('img');
      cover.src = `/${post.image}`;
      cover.alt = post.title.hi || post.title.en;
      cover.style.maxWidth = '100%';
      preview.append(cover);
    }
    const heading = document.createElement('h2');
    heading.textContent = post.title.hi || post.title.en || 'Post title';
    preview.append(heading);
    const date = document.createElement('time');
    date.textContent = post.date;
    preview.append(date);
    post.body.forEach(block => {
      if (block.type === 'image') {
        if (!block.src) return;
        const figure = document.createElement('figure');
        const image = document.createElement('img');
        image.src = `/${block.src}`;
        image.alt = block.caption.hi || block.caption.en;
        figure.append(image);
        if (image.alt) {
          const caption = document.createElement('figcaption');
          caption.textContent = image.alt;
          figure.append(caption);
        }
        preview.append(figure);
      } else {
        const element = document.createElement(block.type === 'heading' ? 'h3' : 'p');
        element.innerHTML = cleanHtml(block.text.hi || block.text.en);
        preview.append(element);
      }
    });
    const placeholder = preview.querySelector('.preview-placeholder');
    if (placeholder) placeholder.remove();
  }

  async function uploadImage(file) {
    const response = await fetch('/api/images', {
      method: 'POST',
      headers: { 'Content-Type': file.type, 'X-File-Name': encodeURIComponent(file.name) },
      body: file,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Picture upload failed.');
    return result;
  }

  function setCover(path) {
    const image = $('#cover-preview');
    image.dataset.path = path || '';
    image.hidden = !path;
    if (path) image.src = `/${path}`;
    updatePreview();
  }

  function resetForm() {
    form.reset();
    blocks.replaceChildren();
    $('#cover-preview').dataset.path = '';
    $('#cover-preview').hidden = true;
    preview.innerHTML = '<p class="preview-placeholder">Your post preview appears here.</p>';
  }

  function showForm(isNew) {
    form.hidden = false;
    $('#empty-state').hidden = true;
    $('#delete-post').hidden = isNew;
    saveButton.disabled = false;
    $('#form-heading').textContent = isNew ? 'Create a post' : 'Edit post';
    $('#post-id').readOnly = !isNew;
    renderList();
  }

  async function loadPosts() {
    posts = await api('/api/posts');
    posts.sort((a, b) => b.date.localeCompare(a.date));
    renderList();
  }

  async function openPost(id) {
    try {
      showStatus('Loading post…');
      const post = await api(`/api/posts/${encodeURIComponent(id)}`);
      currentId = id;
      resetForm();
      $('#post-id').value = post.id;
      $('#post-date').value = post.date;
      $('#title-hi').value = post.title?.hi || '';
      $('#title-en').value = post.title?.en || '';
      $('#tags').value = (post.tags || []).join(', ');
      $('#excerpt-hi').value = post.excerpt?.hi || '';
      $('#excerpt-en').value = post.excerpt?.en || '';
      setCover(post.image || '');
      (post.body || []).forEach(block => addBlock(block.type, block));
      showForm(false);
      showStatus('Editing saved post.');
      updatePreview();
    } catch (error) {
      showStatus(error.message, 'error');
    }
  }

  function startNewPost() {
    currentId = null;
    resetForm();
    const now = new Date();
    $('#post-date').value = now.toISOString().slice(0, 10);
    $('#post-id').value = `post-${now.toISOString().slice(0, 10).replace(/-/g, '')}`;
    $('#title-hi').value = '';
    $('#title-en').value = '';
    $('#tags').value = '';
    $('#excerpt-hi').value = '';
    $('#excerpt-en').value = '';
    addBlock('paragraph');
    showForm(true);
    showStatus('Drafting a new post.');
    updatePreview();
    $('#title-hi').focus();
  }

  async function savePost(event) {
    event.preventDefault();
    const post = postData();
    const isNew = !currentId;
    if (!post.id || !post.date || !(post.title.hi || post.title.en)) {
      showStatus('Enter a post ID, date, and at least one title.', 'error');
      return;
    }
    if (post.body.some(block => block.type === 'image' && !block.src)) {
      showStatus('Choose a picture or remove the empty picture block.', 'error');
      return;
    }
    saveButton.disabled = true;
    showStatus('Saving post…');
    try {
      await api(isNew ? `/api/posts/${encodeURIComponent(post.id)}` : `/api/posts/${encodeURIComponent(currentId)}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(post),
      });
      currentId = post.id;
      await loadPosts();
      $('#post-id').readOnly = true;
      $('#delete-post').hidden = false;
      $('#form-heading').textContent = 'Edit post';
      showStatus('Saved locally. The live website is unchanged until you publish with Git.', 'success');
    } catch (error) {
      showStatus(error.message, 'error');
    } finally {
      saveButton.disabled = false;
    }
  }

  async function deletePost() {
    if (!currentId || !window.confirm('Delete this post and its JSON file? Uploaded pictures will be kept.')) return;
    try {
      await api(`/api/posts/${encodeURIComponent(currentId)}`, { method: 'DELETE' });
      currentId = null;
      form.hidden = true;
      $('#empty-state').hidden = false;
      $('#form-heading').textContent = 'Choose a post or create one';
      resetForm();
      await loadPosts();
      showStatus('Post deleted locally. Commit the deletion to remove it from the live website.', 'success');
    } catch (error) {
      showStatus(error.message, 'error');
    }
  }

  $('#new-post').addEventListener('click', startNewPost);
  $('#save-post').addEventListener('click', savePost);
  $('#delete-post').addEventListener('click', deletePost);
  $('#search-posts').addEventListener('input', renderList);
  $('#post-form').addEventListener('input', updatePreview);
  document.querySelectorAll('[data-add-block]').forEach(button => {
    button.addEventListener('click', () => addBlock(button.dataset.addBlock));
  });
  document.querySelectorAll('[data-command]').forEach(button => {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      if (!activeEditor) return;
      activeEditor.focus();
      document.execCommand(button.dataset.command, false);
      updatePreview();
    });
  });
  $('#cover-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      showStatus('Uploading cover…');
      const uploaded = await uploadImage(file);
      setCover(uploaded.path);
      showStatus('Cover uploaded.', 'success');
    } catch (error) {
      showStatus(error.message, 'error');
    }
    event.target.value = '';
  });
  $('#clear-cover').addEventListener('click', () => setCover(''));

  loadPosts()
    .then(() => showStatus('Ready. Posts are stored in this repository.'))
    .catch(error => showStatus(error.message, 'error'));
})();
