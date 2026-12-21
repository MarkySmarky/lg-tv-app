// Side menu: a slim strip of icons on the left of every screen except the player.
// Left from a screen's left-most item opens it with labels; Up/Down move, OK goes, Right/Back close.
(function (App) {
  'use strict';
  var UI = App.UI;
  var ITEMS = [
    // Drawn as SVG paths (24×24): TV fonts lack most symbol glyphs and show squares.
    ['home', 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', 'Home'],
    ['search', 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5L21 21', 'Search'],
    ['favorites', 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.2-.9z', 'Favorites'],
    ['countries', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', 'Countries'],
    ['categories', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', 'Categories'],
    ['settings', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1', 'Settings']
  ];
  var SVG = 'http://www.w3.org/2000/svg';
  function icon(d) {
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    var p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
    return svg;
  }

  function SideMenu(el, onSelect) {
    var self = this;
    this.el = el;
    this.onSelect = onSelect;
    this.isOpen = false;
    this.index = 0;
    this.section = null;
    this.items = [];
    el.className = 'menu';
    var brand = UI.el('div', 'menu-brand');
    var logo = UI.el('div', 'menu-logo');
    logo.appendChild(UI.el('i', 'menu-wave'));
    var img = UI.el('img');
    img.src = 'largeIcon.png';
    logo.appendChild(img);
    brand.appendChild(logo);
    var words = UI.el('div', 'menu-words');
    words.appendChild(UI.el('div', 'menu-name', 'Live TV'));
    words.appendChild(UI.el('div', 'menu-ver', 'v' + App.config.version));
    brand.appendChild(words);
    el.appendChild(brand);
    ITEMS.forEach(function (it, i) {
      var mi = UI.el('div', 'mi');
      mi.appendChild(icon(it[1]));
      mi.appendChild(UI.el('span', 'label', it[2]));
      mi.addEventListener('mouseenter', function () { if (!self.isOpen) self.open(self.section); self.focus(i); });
      mi.addEventListener('click', function () { self.select(i); });
      el.appendChild(mi);
      self.items.push(mi);
    });
    el.addEventListener('mouseleave', function () { if (self.isOpen) self.close(); });
  }

  SideMenu.prototype.keyIndex = function (key) {
    for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i][0] === key) return i;
    return 0;
  };

  // section: the current screen's menu item (or null). visible: false hides the strip (player).
  SideMenu.prototype.setSection = function (section, visible) {
    this.section = section;
    this.el.style.display = visible === false ? 'none' : '';
    for (var i = 0; i < this.items.length; i++) {
      this.items[i].classList.toggle('current', ITEMS[i][0] === section);
    }
  };

  SideMenu.prototype.focus = function (i) {
    if (this.items[this.index]) this.items[this.index].classList.remove('focused');
    this.index = i;
    this.items[i].classList.add('focused');
  };

  SideMenu.prototype.open = function (section) {
    this.isOpen = true;
    this.el.classList.add('open');
    this.focus(this.keyIndex(section));
  };

  SideMenu.prototype.close = function () {
    this.isOpen = false;
    this.el.classList.remove('open');
    if (this.items[this.index]) this.items[this.index].classList.remove('focused');
  };

  SideMenu.prototype.select = function (i) {
    this.close();
    this.onSelect(ITEMS[i][0]);
  };

  SideMenu.prototype.onAction = function (a) {
    if (a === 'up' && this.index > 0) this.focus(this.index - 1);
    else if (a === 'down' && this.index < this.items.length - 1) this.focus(this.index + 1);
    else if (a === 'ok') this.select(this.index);
    else if (a === 'right' || a === 'back') this.close();
    return true;
  };

  App.SideMenu = SideMenu;
})(window.App = window.App || {});
