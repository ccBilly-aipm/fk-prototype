/* fk-prototype-html · 单文件原型运行时（无外部依赖） */
(function () {
  'use strict';

  var dataEl = document.getElementById('fk-data');
  var DATA = dataEl ? JSON.parse(dataEl.textContent) : { interactions: [], excel: {}, pages: [] };
  var app = document.getElementById('fk-app');
  var contentSlot = document.querySelector('.fk-content-slot');
  var headerTitleEl = document.getElementById('fk-header-title');
  var toastEl = document.getElementById('fk-toast');
  var navToggle = document.getElementById('fk-nav-toggle');
  var navBackdrop = document.getElementById('fk-nav-backdrop');
  var pageEls = Array.prototype.slice.call(document.querySelectorAll('.fk-page'));
  var ruleMap = {};
  var tableControllers = {};
  var openOverlayKey = null;
  var toastTimer = null;
  var mobileMq = window.matchMedia('(max-width: 840px)');

  (DATA.interactions || []).forEach(function (rule) {
    if (rule && rule.id) ruleMap[rule.id] = rule;
  });

  function qs(selector, root) {
    return (root || document).querySelector(selector);
  }

  function qsa(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(value));
    return String(value).replace(/["\\]/g, '\\$&');
  }

  function byData(attr, value, root) {
    return qsa('[' + attr + '="' + cssEscape(value) + '"]', root);
  }

  function closest(el, selector) {
    while (el && el.nodeType === 1) {
      if (el.matches && el.matches(selector)) return el;
      el = el.parentElement;
    }
    return null;
  }

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('is-show');
    }, 2400);
  }

  function pageTitle(pageId) {
    var found = (DATA.pages || []).filter(function (page) {
      return page.id === pageId;
    })[0];
    return found ? found.title : pageId;
  }

  /* ---------- 页面切换 ---------- */
  function activatePage(pageId, options) {
    var target = null;
    pageEls.forEach(function (page) {
      var active = page.getAttribute('data-page-id') === pageId;
      page.hidden = !active;
      if (active) target = page;
    });
    if (!target) return false;
    app.setAttribute('data-active-page', pageId);
    if (headerTitleEl) {
      headerTitleEl.textContent = target.getAttribute('data-header-title') || DATA.projectName || '';
    }
    var activeNav = target.getAttribute('data-active-nav') || '';
    qsa('.fk-nav-item').forEach(function (item) {
      var active = !!activeNav && item.getAttribute('data-nav-id') === activeNav;
      item.classList.toggle('is-active', active);
    });
    if (contentSlot) contentSlot.scrollTop = 0;
    document.title = pageTitle(pageId) + ' · ' + (DATA.projectName || '原型');
    if (!options || options.updateHash !== false) {
      var hash = '#/' + encodeURIComponent(pageId);
      if (location.hash !== hash) location.hash = hash;
    }
    return true;
  }

  function activateTab(pageId, tabId) {
    if (!tabId) return;
    var page = pageId ? qs('.fk-page[data-page-id="' + cssEscape(pageId) + '"]') : qs('.fk-page:not([hidden])');
    if (!page) return;
    var tab = qs('.fk-tab[data-tab-id="' + cssEscape(tabId) + '"]', page);
    if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
  }

  /* ---------- 交互规则 ---------- */
  function runRules(ids, contextRow, triggerFilter) {
    if (!ids) return;
    String(ids)
      .split(/\s+/)
      .forEach(function (id) {
        if (!id) return;
        var rule = ruleMap[id];
        if (!rule) return;
        if (triggerFilter && rule.trigger !== triggerFilter) return;
        var payload = rule.payload || {};
        switch (rule.action) {
          case 'navigate-page':
            if (payload.pageId) activatePage(payload.pageId);
            break;
          case 'switch-tab':
            activateTab(payload.pageId, payload.tabId);
            break;
          case 'open-modal':
          case 'open-drawer':
            openOverlay(rule.overlayKey || payload.modalBlockId || payload.drawerBlockId, contextRow);
            break;
          case 'show-tooltip':
            revealTooltip(rule.tooltipKey || payload.tooltipBlockId);
            break;
          case 'download-excel':
            downloadExcel(rule.excelKey || rule.id);
            break;
          case 'show-toast':
            toast(payload.message || '操作成功');
            break;
          default:
            break;
        }
      });
  }

  function bindRuleElements() {
    qsa('[data-rule-ids]').forEach(function (el) {
      if (el.matches('.fk-tab, [data-dd], [data-excel], [data-overlay-trigger]')) return;
      var trigger = el.getAttribute('data-rule-trigger') || 'click';
      if (trigger !== 'click') return;
      el.addEventListener('click', function (event) {
        event.preventDefault();
        runRules(el.getAttribute('data-rule-ids'), closest(el, 'tr[data-row-id]'), 'click');
      });
    });
  }

  function bindStubActions() {
    qsa('[data-action-label]').forEach(function (el) {
      if (el.hasAttribute('data-rule-ids') || el.hasAttribute('data-excel') || el.hasAttribute('data-overlay-trigger')) {
        return;
      }
      el.addEventListener('click', function () {
        toast('原型演示：「' + el.getAttribute('data-action-label') + '」暂未配置交互');
      });
    });
  }

  /* ---------- 侧边栏 ---------- */
  function initSidebar() {
    var collapseKey = 'fk-prototype:collapsed:' + (DATA.projectName || 'prototype');
    try {
      var stored = localStorage.getItem(collapseKey);
      if (stored !== null && !mobileMq.matches) app.classList.toggle('is-collapsed', stored === '1');
    } catch (error) {
      /* localStorage 不可用时保持默认 */
    }

    qsa('.fk-nav-item').forEach(function (item) {
      item.addEventListener('click', function () {
        var pageId = item.getAttribute('data-page-id');
        if (pageId) activatePage(pageId);
        if (item.getAttribute('data-has-children') === 'true') {
          var open = item.classList.toggle('is-open');
          var children = item.nextElementSibling;
          if (children && children.classList.contains('fk-nav-children')) children.hidden = !open;
        }
        if (mobileMq.matches) app.classList.remove('is-nav-open');
      });
    });

    if (navToggle) {
      navToggle.addEventListener('click', function () {
        if (mobileMq.matches) {
          app.classList.toggle('is-nav-open');
          return;
        }
        var collapsed = app.classList.toggle('is-collapsed');
        try {
          localStorage.setItem(collapseKey, collapsed ? '1' : '0');
        } catch (error) {
          /* 忽略持久化失败 */
        }
      });
    }

    if (navBackdrop) {
      navBackdrop.addEventListener('click', function () {
        app.classList.remove('is-nav-open');
      });
    }
  }

  /* ---------- 数据表格 ---------- */
  function initTables() {
    qsa('[data-table-id]').forEach(function (section) {
      var table = qs('table.fk-table', section);
      if (!table) return;
      var bodyRows = qsa('tbody tr[data-row-id]', table);
      var emptyRow = qs('tbody tr.fk-table-empty', table);
      var pageSize = parseInt(section.getAttribute('data-page-size') || '10', 10) || 10;
      var declaredTotal = parseInt(section.getAttribute('data-total') || '0', 10) || 0;
      var showPagination = section.getAttribute('data-show-pagination') === 'true';
      var totalEl = qs('[data-table-total]', section);
      var pageEl = qs('[data-table-page]', section);
      var prevBtn = qs('[data-table-prev]', section);
      var nextBtn = qs('[data-table-next]', section);
      var selectAll = qs('[data-select-all]', table);
      var headers = qsa('thead th[data-col-title]', table).map(function (th) {
        return {
          title: th.getAttribute('data-col-title') || '',
          index: parseInt(th.getAttribute('data-col-index') || '0', 10),
        };
      });
      var page = 1;
      var statusValue = '';
      var filters = [];
      var filtered = bodyRows.slice();

      function rowVisibleSlice() {
        var start = (page - 1) * pageSize;
        return filtered.slice(start, start + pageSize);
      }

      function syncSelectAll() {
        if (!selectAll) return;
        var visible = rowVisibleSlice();
        var checked = visible.length > 0 && visible.every(function (row) { return row.__checked === true; });
        selectAll.checked = checked;
        selectAll.indeterminate = !checked && visible.some(function (row) { return row.__checked === true; });
      }

      function matchFilter(row, filter) {
        if (filter.kind === 'keyword') {
          var needle = String(filter.value || '').toLowerCase();
          if (!needle) return true;
          return String(row.textContent || '').toLowerCase().indexOf(needle) >= 0;
        }
        var header = null;
        headers.forEach(function (item) {
          if (header) return;
          if (item.title === filter.label || (filter.label && item.title.indexOf(filter.label) >= 0)) header = item;
        });
        if (!header) return true;
        var cell = row.children[header.index];
        if (!cell) return true;
        var text = String(cell.textContent || '').trim();
        if (filter.type === 'select') {
          return text === filter.display || text === filter.value || (filter.display && text.indexOf(filter.display) >= 0);
        }
        return text.toLowerCase().indexOf(String(filter.value || '').toLowerCase()) >= 0;
      }

      function render() {
        var pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
        if (page > pageCount) page = pageCount;
        var visible = rowVisibleSlice();
        bodyRows.forEach(function (row) {
          row.hidden = visible.indexOf(row) < 0;
        });
        if (emptyRow) emptyRow.hidden = filtered.length !== 0;
        if (totalEl) {
          totalEl.textContent = String(statusValue || filters.length > 0 ? filtered.length : declaredTotal || bodyRows.length);
        }
        if (pageEl) pageEl.textContent = page + ' / ' + pageCount;
        if (prevBtn) prevBtn.disabled = page <= 1;
        if (nextBtn) nextBtn.disabled = page >= pageCount || !showPagination;
        syncSelectAll();
      }

      function apply() {
        filtered = bodyRows.filter(function (row) {
          if (statusValue && row.getAttribute('data-status-value') !== statusValue) return false;
          return filters.every(function (filter) {
            return matchFilter(row, filter);
          });
        });
        page = 1;
        render();
      }

      if (prevBtn) {
        prevBtn.addEventListener('click', function () {
          if (page > 1) {
            page -= 1;
            render();
          }
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener('click', function () {
          var pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
          if (page < pageCount) {
            page += 1;
            render();
          }
        });
      }

      qsa('tbody input[type="checkbox"][data-row-check]', table).forEach(function (checkbox) {
        checkbox.addEventListener('change', function () {
          var row = closest(checkbox, 'tr[data-row-id]');
          if (row) row.__checked = checkbox.checked;
          syncSelectAll();
        });
      });

      if (selectAll) {
        selectAll.addEventListener('change', function () {
          rowVisibleSlice().forEach(function (row) {
            row.__checked = selectAll.checked;
            var checkbox = qs('input[data-row-check]', row);
            if (checkbox) checkbox.checked = selectAll.checked;
          });
          selectAll.indeterminate = false;
        });
      }

      var controller = {
        setStatus: function (value) {
          statusValue = value || '';
          apply();
        },
        setFilters: function (list) {
          filters = Array.isArray(list) ? list : [];
          apply();
        },
      };
      tableControllers[section.getAttribute('data-table-id')] = controller;
      render();
    });
  }

  /* ---------- 状态 Tab ---------- */
  function initTabs() {
    qsa('.fk-tabs').forEach(function (block) {
      var tableId = block.getAttribute('data-filter-table') || '';
      qsa('.fk-tab', block).forEach(function (tab) {
        tab.addEventListener('click', function () {
          if (tab.getAttribute('aria-selected') === 'true') return;
          qsa('.fk-tab', block).forEach(function (item) {
            var active = item === tab;
            item.classList.toggle('is-active', active);
            item.setAttribute('aria-selected', active ? 'true' : 'false');
          });
          var controller = tableId ? tableControllers[tableId] : null;
          if (controller) controller.setStatus(tab.getAttribute('data-status-value') || '');
          runRules(tab.getAttribute('data-rule-ids'), null, 'click');
        });
      });
    });
  }

  /* ---------- 筛选栏 ---------- */
  function initFilters() {
    qsa('.fk-filter').forEach(function (bar) {
      var tableId = bar.getAttribute('data-filter-for') || '';
      var controller = tableId ? tableControllers[tableId] : null;
      if (!controller) return;
      var items = qsa('[data-filter-item]', bar);
      var queryBtn = qs('[data-filter-query]', bar);

      function controlOf(item) {
        return qs('input[data-filter-control], select[data-filter-control]', item);
      }

      function collect() {
        var list = [];
        items.forEach(function (item) {
          var control = controlOf(item);
          if (!control) return;
          var value = String(control.value || '').trim();
          if (!value) return;
          var label = item.getAttribute('data-filter-label') || '';
          var display = value;
          if (control.tagName === 'SELECT' && control.selectedIndex >= 0) {
            display = String(control.options[control.selectedIndex].textContent || '').trim();
          }
          list.push({
            label: label,
            kind: /关键字|关键词|搜索/.test(label) ? 'keyword' : 'column',
            type: control.tagName === 'SELECT' ? 'select' : 'input',
            value: value,
            display: display,
          });
        });
        return list;
      }

      qsa('[data-filter-choice]', bar).forEach(function (choice) {
        choice.addEventListener('click', function () {
          var item = closest(choice, '[data-filter-item]');
          var control = item ? controlOf(item) : null;
          if (!item || !control) return;
          control.value = choice.getAttribute('data-value') || '';
          qsa('[data-filter-choice]', item).forEach(function (btn) {
            btn.classList.toggle('is-active', btn === choice);
          });
        });
      });

      if (queryBtn) {
        queryBtn.addEventListener('click', function () {
          controller.setFilters(collect());
        });
      }

      var resetBtn = qs('[data-filter-reset]', bar);
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          items.forEach(function (item) {
            var control = controlOf(item);
            if (!control) return;
            var initial = control.getAttribute('data-default-value');
            if (initial !== null) control.value = initial;
            else if (control.tagName === 'SELECT') control.selectedIndex = 0;
            else control.value = '';
            qsa('[data-filter-choice]', item).forEach(function (btn) {
              btn.classList.toggle('is-active', btn.getAttribute('data-value') === control.value);
            });
          });
          controller.setFilters([]);
        });
      }

      qsa('input[data-filter-control]', bar).forEach(function (input) {
        input.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' && queryBtn) queryBtn.click();
        });
      });
    });
  }

  /* ---------- 下拉 / 级联选择 ---------- */
  function initDropdowns() {
    qsa('[data-dd]').forEach(function (root) {
      var control = qs('[data-dd-control]', root);
      var panel = qs('[data-dd-panel]', root);
      var search = qs('[data-dd-search]', root);
      var tags = qs('[data-dd-tags]', root);
      var multiple = root.getAttribute('data-multiple') === 'true';
      var placeholder = root.getAttribute('data-placeholder') || '请选择';
      var options = qsa('[data-dd-option]', root);
      var selected = [];
      options.forEach(function (option) {
        if (option.getAttribute('data-selected') === 'true') selected.push(option.getAttribute('data-value'));
      });

      function optionLabel(value) {
        var found = options.filter(function (option) {
          return option.getAttribute('data-value') === value;
        })[0];
        return found ? found.getAttribute('data-path') || found.getAttribute('data-label') || value : value;
      }

      function syncOptions() {
        options.forEach(function (option) {
          option.classList.toggle('is-selected', selected.indexOf(option.getAttribute('data-value')) >= 0);
        });
      }

      function renderTags() {
        if (!tags) return;
        tags.innerHTML = '';
        if (selected.length === 0) {
          var placeholderEl = document.createElement('span');
          placeholderEl.className = 'fk-dd-placeholder';
          placeholderEl.textContent = placeholder;
          tags.appendChild(placeholderEl);
          return;
        }
        selected.forEach(function (value) {
          var tag = document.createElement('span');
          tag.className = 'fk-dd-tag';
          var text = document.createElement('span');
          text.className = 'fk-dd-tag-text';
          text.textContent = optionLabel(value);
          tag.appendChild(text);
          var remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'fk-dd-tag-x';
          remove.setAttribute('aria-label', '移除');
          remove.textContent = '×';
          remove.addEventListener('click', function (event) {
            event.stopPropagation();
            selected = selected.filter(function (item) { return item !== value; });
            syncOptions();
            renderTags();
            fireChange();
          });
          tag.appendChild(remove);
          tags.appendChild(tag);
        });
      }

      function fireChange() {
        runRules(root.getAttribute('data-rule-ids'), null, 'change');
      }

      function setOpen(open) {
        root.classList.toggle('is-open', open);
        if (panel) panel.hidden = !open;
        if (control) control.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open && search) {
          setTimeout(function () { search.focus(); }, 20);
        }
      }

      if (control) {
        control.addEventListener('click', function () {
          setOpen(panel ? panel.hidden : false);
        });
        control.addEventListener('keydown', function (event) {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setOpen(panel ? panel.hidden : false);
          }
        });
      }

      options.forEach(function (option) {
        option.addEventListener('click', function (event) {
          event.stopPropagation();
          var hasChildren = option.getAttribute('data-children') === 'true';
          if (hasChildren) {
            option.classList.toggle('is-open');
            var group = option.parentElement;
            var children = group ? qs('.fk-dd-children', group) : null;
            if (children) children.hidden = !option.classList.contains('is-open');
            return;
          }
          var value = option.getAttribute('data-value');
          if (multiple) {
            if (selected.indexOf(value) >= 0) selected = selected.filter(function (item) { return item !== value; });
            else selected.push(value);
          } else {
            selected = [value];
            setOpen(false);
          }
          syncOptions();
          renderTags();
          fireChange();
        });
      });

      if (search) {
        search.addEventListener('input', function () {
          var needle = search.value.trim().toLowerCase();
          qsa('.fk-dd-group', root).forEach(function (group) {
            var anyVisible = false;
            qsa('[data-dd-option]', group).forEach(function (option) {
              var text = String(option.getAttribute('data-path') || option.getAttribute('data-label') || '').toLowerCase();
              var match = !needle || text.indexOf(needle) >= 0;
              option.hidden = !match;
              if (match) anyVisible = true;
            });
            group.hidden = !anyVisible;
            if (needle) {
              qsa('.fk-dd-children', group).forEach(function (children) {
                children.hidden = false;
              });
            }
          });
        });
      }

      document.addEventListener('click', function (event) {
        if (!root.contains(event.target)) setOpen(false);
      });

      root.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') setOpen(false);
      });

      syncOptions();
      renderTags();
    });
  }

  /* ---------- 悬浮窗字段 ---------- */
  function revealTooltip(key) {
    if (!key) return;
    var wrap = byData('data-tooltip-key', key)[0];
    if (!wrap) return;
    var tip = qs('.fk-tooltip', wrap);
    var trigger = qs('.fk-tooltip-trigger', wrap);
    if (tip) tip.classList.add('is-open');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
  }

  function initTooltips() {
    qsa('.fk-tooltip-wrap').forEach(function (wrap) {
      var trigger = qs('.fk-tooltip-trigger', wrap);
      var tip = qs('.fk-tooltip', wrap);
      if (!trigger || !tip) return;
      var mode = wrap.getAttribute('data-trigger') || 'hover';

      function setOpen(open) {
        tip.classList.toggle('is-open', open);
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
      }

      if (mode === 'hover') {
        wrap.addEventListener('mouseenter', function () { setOpen(true); });
        wrap.addEventListener('mouseleave', function () { setOpen(false); });
        trigger.addEventListener('focus', function () { setOpen(true); });
        trigger.addEventListener('blur', function () { setOpen(false); });
      } else {
        trigger.addEventListener('click', function (event) {
          event.stopPropagation();
          setOpen(!tip.classList.contains('is-open'));
        });
        document.addEventListener('click', function (event) {
          if (!wrap.contains(event.target)) setOpen(false);
        });
      }

      trigger.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') setOpen(false);
      });
    });
  }

  /* ---------- 弹窗 / 抽屉 ---------- */
  function fillOverlayContext(overlay, row) {
    if (!overlay || !row) return;
    var host = qs('[data-overlay-context]', overlay);
    if (!host) return;
    var payload = {};
    try {
      payload = JSON.parse(row.getAttribute('data-row') || '{}');
    } catch (error) {
      payload = {};
    }
    var keys = Object.keys(payload);
    if (keys.length === 0) return;
    var dl = qs('.fk-overlay-dl', host);
    if (!dl) return;
    dl.innerHTML = '';
    keys.forEach(function (key) {
      var dt = document.createElement('dt');
      dt.textContent = key;
      var dd = document.createElement('dd');
      var value = payload[key];
      dd.textContent = value === null || value === undefined || value === '' ? '—' : String(value);
      dl.appendChild(dt);
      dl.appendChild(dd);
    });
    host.hidden = false;
  }

  function openOverlay(key, contextRow) {
    if (!key) return;
    var overlay = byData('data-overlay-key', key)[0];
    if (!overlay) {
      toast('未找到目标弹窗 / 抽屉');
      return;
    }
    closeOverlay(true);
    fillOverlayContext(overlay, contextRow);
    overlay.hidden = false;
    var show = function () { overlay.classList.add('is-open'); };
    if (window.requestAnimationFrame) window.requestAnimationFrame(show);
    else setTimeout(show, 0);
    document.body.classList.add('fk-lock');
    openOverlayKey = key;
    var focusTarget = qs('[data-overlay-close]', overlay);
    if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 60);
  }

  function closeOverlay(immediate) {
    var overlay = openOverlayKey ? byData('data-overlay-key', openOverlayKey)[0] : qs('.fk-overlay.is-open');
    openOverlayKey = null;
    if (!overlay) {
      document.body.classList.remove('fk-lock');
      return;
    }
    overlay.classList.remove('is-open');
    if (immediate) {
      overlay.hidden = true;
      document.body.classList.remove('fk-lock');
    } else {
      setTimeout(function () {
        if (!overlay.classList.contains('is-open')) {
          overlay.hidden = true;
          document.body.classList.remove('fk-lock');
        }
      }, 240);
    }
  }

  function initOverlays() {
    qsa('[data-overlay-trigger]').forEach(function (button) {
      button.addEventListener('click', function (event) {
        event.preventDefault();
        openOverlay(button.getAttribute('data-overlay-trigger'), null);
      });
    });
    qsa('[data-overlay-close]').forEach(function (button) {
      button.addEventListener('click', function () { closeOverlay(); });
    });
    qsa('[data-overlay-confirm]').forEach(function (button) {
      button.addEventListener('click', function () {
        toast('原型演示：已提交');
        closeOverlay();
      });
    });
    qsa('[data-overlay-excel]').forEach(function (button) {
      button.addEventListener('click', function () {
        downloadExcel(button.getAttribute('data-overlay-excel'));
      });
    });
  }

  /* ---------- Excel 下载 ---------- */
  function downloadExcel(key) {
    var file = DATA.excel && DATA.excel[key];
    if (!file) {
      toast('当前交互未配置可下载的 Excel 数据');
      return;
    }
    var blob = new Blob(['\ufeff' + String(file.content || '')], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.fileName || 'export.csv';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(function () {
      if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
      URL.revokeObjectURL(url);
    }, 500);
    toast('已开始下载 ' + (file.fileName || 'export.csv'));
  }

  function initExcelButtons() {
    qsa('[data-excel]').forEach(function (button) {
      button.addEventListener('click', function () {
        downloadExcel(button.getAttribute('data-excel'));
      });
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    initSidebar();
    initTables();
    initTabs();
    initFilters();
    initDropdowns();
    initTooltips();
    initOverlays();
    initExcelButtons();
    bindRuleElements();
    bindStubActions();

    var hashPage = '';
    try {
      hashPage = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
    } catch (error) {
      hashPage = '';
    }
    var defaultPage = DATA.defaultPageId || (pageEls[0] && pageEls[0].getAttribute('data-page-id')) || '';
    if (!activatePage(hashPage || defaultPage, { updateHash: false })) {
      activatePage(defaultPage, { updateHash: false });
    }
    if (!location.hash && app.getAttribute('data-active-page')) {
      history.replaceState(null, '', '#/' + encodeURIComponent(app.getAttribute('data-active-page')));
    }

    window.addEventListener('hashchange', function () {
      var pageId = '';
      try {
        pageId = decodeURIComponent((location.hash || '').replace(/^#\/?/, ''));
      } catch (error) {
        pageId = '';
      }
      if (pageId) activatePage(pageId, { updateHash: false });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      closeOverlay();
      app.classList.remove('is-nav-open');
    });

    if (mobileMq.addEventListener) {
      mobileMq.addEventListener('change', function () {
        app.classList.remove('is-nav-open');
      });
    }
  }

  boot();
})();
