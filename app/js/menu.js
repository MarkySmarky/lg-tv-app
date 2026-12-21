// Side menu: a slim strip of icons on the left of every screen except the player.
// Left from a screen's left-most item opens it with labels; Up/Down move, OK goes, Right/Back close.
(function (App) {
  'use strict';
  var UI = App.UI;
  var ITEMS = [
    ['home', '⌂', 'Home'], ['search', '⌕', 'Search'], ['favorites', '★', 'Favorites'],
    ['countries', '◍', 'Countries'], ['categories', '▦', 'Categories'], ['settings', '⚙', 'Settings']
  ];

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
      mi.appendChild(UI.el('span', 'icon', it[1]));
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
