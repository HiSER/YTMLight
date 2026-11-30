# Темизация

## Слои переменных

YouTube Music использует три уровня токенов:

1. **Сырая палитра** — `--ytmusic-color-white1`, `--ytmusic-color-black4`,
   `--ytmusic-color-grey2`, альфа-варианты. Имена инвертированы относительно
   светлой темы: `white1` — это основной текст, `black4` — фон.
2. **Семантический слой YT Music** — `--ytmusic-background`,
   `--ytmusic-text-primary`, `--ytmusic-player-bar-background`,
   `--ytmusic-divider`, `--ytmusic-menu-popup-background` и ещё ~100 токенов.
   Именно он используется большинством компонентов.
3. **Общий YouTube-слой** — `--yt-sys-color-baseline--*` и `--paper-*`.
   Нужен общим компонентам (`tp-yt-paper-dialog`, `yt-button-renderer`,
   списки, тосты).

Расширение переопределяет все три уровня на `<html>`. Приоритет: если у
компонента есть семантическая переменная, менять нужно её, а не селектор.

## Палитры и роли

Идентификаторы пресетов сохранены для совместимости настроек:

| Пресет | Характер | Фон | Акцент | Тональное выделение |
| --- | --- | --- | --- | --- |
| Paper | жемчужный, ирис | `#f8f7fc` | `#6746a3` | `#e9e0f8` |
| Soft | шалфей, бирюза | `#f3f8f7` | `#176b59` | `#d9eee5` |
| Warm | песочный, терракота | `#fcf7f0` | `#a34729` | `#f7e3d5` |

`--ytml-accent` используется для основных действий, прогресса и фокуса;
`--ytml-on-accent` — белый текст на акценте. `--ytml-accent-soft` и
`--ytml-accent-soft-hover` различают выбор и наведение. Поверхности,
разделители, тени и текст также имеют оттенок выбранной палитры.
`--ytml-outline-solid` нужен непрозрачным контурам и scrollbar.
Вуаль заголовка использует `--ytml-artwork-wash` и усиленный вариант.

Статические брендовые цвета и цвета поверх обложки нельзя автоматически
заменять акцентом. Палитры проверяет `tests/test_validation.py`: основной
текст ≥ 7:1, вторичный ≥ 4.5:1 на восьми поверхностях; акцент ≥ 4.5:1
на фоне, поверхности и тональном выделении (включая hover), белый текст
на акценте ≥ 4.5:1.
Это проверка непрозрачных токенов; наложения проверяются в Chrome.

Локальные фиксы дополнительно покрывают разделители строк настроек
(`.items.ytmusic-setting-category-collection-renderer >
.ytmusic-setting-category-collection-renderer`, исходный `#4e4e4e`) и
контур клавиатурного фокуса кнопки Play в боковом гиде. Выбранный пункт
гида и настроек использует тональный акцент, отличный от hover.

## Карта маппинга

Полная таблица — в `src/css/10-theme.css`, здесь основные соответствия.

| Переменная сайта | Назначение | Значение YTMLight |
| --- | --- | --- |
| `--ytmusic-background` | фон страницы | `--ytml-bg` |
| `--ytmusic-general-background-a/c` | фоновые уровни | `--ytml-bg-subtle` / `--ytml-bg` |
| `--ytmusic-nav-bar` | верхняя панель и гид | `--ytml-nav` |
| `--ytmusic-player-bar-background` | нижний плеер | `--ytml-player` |
| `--ytmusic-text-primary` | основной текст | `--ytml-text` |
| `--ytmusic-text-secondary` | вторичный текст | `--ytml-text-secondary` |
| `--ytmusic-icon-inactive` | иконки | `--ytml-icon` |
| `--ytmusic-divider` | разделители | `--ytml-divider` |
| `--ytmusic-call-to-action` | ссылки и акценты | `--ytml-accent` |
| `--ytmusic-menu-popup-background` | контекстные меню | `--ytml-menu` |
| `--ytmusic-dialog-background-color` | диалоги | `--ytml-dialog` |
| `--ytmusic-progress-container` | трек прогресса | `--ytml-progress-track` |
| `--ytmusic-color-white1` | базовый «текстовый» цвет | `--ytml-text` |
| `--ytmusic-color-black4` | базовый фон | `--ytml-bg` |

## Правило оверлеев

`--ytmusic-overlay-*` — ловушка. Исторически это «текст поверх обложки», но в
текущем CSS сайта `--ytmusic-overlay-text-secondary` используется и как
обычный вторичный текст (148 использований: подписи под карточками, byline в
плеере, настройки). Поэтому:

- глобально `--ytmusic-overlay-text-secondary` переопределён в тёмный
  вторичный цвет;
- контексты, которые действительно лежат на обложке, переопределяют
  переменные локально:
  - `[player-fullscreened]` — белый текст и контролы;
  - `ytmusic-immersive-header-renderer` — вместо тёмной вуали ставится
    светлая (`rgba(255,255,255,.82)`), поэтому глобальный тёмный текст
    остаётся читаемым.

Не возвращайте `overlay-text-primary/secondary` в белый глобально: половина
интерфейса станет невидимой.

## Слои фона страницы плеера

Страница плеера — самый сложный случай, там три слоя:

1. `ytmusic-player-page .background-thumbnail` — размытая копия обложки
   (`filter: blur(80px)`), из-за которой тёмная обложка даёт почти чёрный фон.
2. `.background-gradient.ytmusic-player-page` — градиент
   `rgba(0,0,0,.6) → --ytmusic-player-page-background`.
3. Контент: обложка, заголовок, вкладки, контролы.

В светлой теме:

- градиент заменяется на `rgba(15,23,42,.07) → --ytml-bg`;
- размытая фоновая копия обложки получает `opacity: .08`, чтобы не создавать
  серую вуаль поверх палитры (сама обложка не меняется);
- вкладки (`Up next / Lyrics / Comments / Related`) перекрашиваются в тёмный
  текст, потому что сайт задаёт им `#fff`;
- `ytmusic-player` (контейнер видео) получает светлый фон вместо `#606060`.

Не применяйте `opacity` к `ytmusic-fullbleed-thumbnail-renderer` глобально:
на главной это фон, а на страницах артистов — часть иммерсивного заголовка.
Правило должно быть ограничено контекстом (см. `20-components.css`).

## Логотип и wordmark

В тёмной теме сайт подставляет `on_platform_logo_dark.svg` — белый wordmark +
красный значок. Отдельного светлого SVG у сайта нет. Поэтому:

```css
ytmusic-logo img.logo {
  filter: invert(1) hue-rotate(180deg);
}
```

Инверсия делает белый текст тёмным, а поворот тона возвращает красный цвет
значка. Это единственный фильтр в проекте; не переносите его на другие
изображения.

## Как добавить пресет

1. В `src/css/00-tokens.css` добавить блок:

   ```css
   html[data-ytmlight-preset="sepia"]:not([data-ytmlight="off"]) {
     --ytml-bg: …;
     --ytml-surface: …;
     /* все токены из базового блока */
   }
   ```

2. В `src/settings.js` добавить имя в `PRESETS`.
3. Добавить пресет в тесты настроек и контраста.
4. В `src/popup.html` — карточку с `value="sepia"` и свотчем.
5. В `README.md` — строку в таблицу палитр.
6. Проверить контраст (`docs/testing.md`) и обновить `CHANGELOG.md`.

## Как добавить точечный фикс

1. Откройте DevTools → Elements, найдите проблемный элемент.
2. Посмотрите Computed → найденные CSS-переменные и итоговый цвет.
3. Если переменная есть — добавьте её в `10-theme.css`.
4. Если цвет захардкожен — добавьте правило в `20-components.css`:

   ```css
   html:not([data-ytmlight="off"]) <селектор> {
     background-color: var(--ytml-surface) !important;
   }
   ```

5. В комментарии укажите, что именно чинится.
6. Проверьте состояние `:hover`, `[disabled]`, `[is-selected]`, `[active]`,
   `[player-fullscreened]`, если они есть.
7. Добавьте страницу/состояние в `docs/testing.md`.

## Когда сайт обновился

Симптомы: белые пятна, невидимый текст, тёмные полосы, «пропавшие» иконки.

Порядок действий:

1. **Соберите актуальный CSS сайта.** В исходном HTML найдите ссылку на
   бандл `music.youtube.com/s/_/ytmusicweb/...` и скачайте её:

   ```bash
   curl -sL '<ссылка_из_html>' -o /tmp/ytm.css
   wc -c /tmp/ytm.css
   ```

2. **Проверьте семантические переменные:**

   ```bash
   grep -o -- '--ytmusic-[a-z0-9-]*' /tmp/ytm.css | sort -u
   grep -o 'html\[music-web-color-migration\]{[^}]*}' /tmp/ytm.css
   ```

   Блок `music-web-color-migration` — актуальная тёмная палитра. По нему видно,
   какие переменные появились/исчезли.

3. **Сравните с `10-theme.css`.** Новые переменные с цветами фона/текста
   добавить в маппинг.

4. **Проверьте `--yt-sys-color-baseline--*`** — общий слой YouTube. Он тоже
   может получить новые токены (например, для новых диалогов).

5. **Найдите новые захардкоженные цвета:**

   ```bash
   grep -o '[^{}]*{[^{}]*background[^;}]*rgba(255,255,255[^;}]*[^{}]*}' /tmp/ytm.css \
     | grep -E '^ytmusic-|^tp-yt-' | head -40
   ```

6. Исправьте, прогоните `python3 scripts/check.py`, обновите `CHANGELOG.md`.

Важно: у базового бандла есть обфусцированные переменные вида `--t…`. На них
опираться нельзя. Работаем только с именованными `--ytmusic-*`,
`--yt-sys-color-baseline--*` и `--paper-*`.

## Известные хрупкие места

| Что | Почему хрупко |
| --- | --- |
| `ytmusic-chip-cloud-chip-renderer` | цвета захардкожены, состояния `[is-selected]` и `.iron-selected` |
| `ytmusic-responsive-header-renderer` | круги кнопок на `rgba(255,255,255,.1)`, позиции кнопок зависят от `num-header-buttons` |
| `ytmusic-immersive-header-renderer` | тёмная вуаль поверх обложки, градиент в фон страницы |
| `ytmusic-toggle-button-renderer` / `yt-button-renderer` | десятки вариантов `style-*` с литеральными цветами |
| `ytmusic-setting-single-option-menu-renderer` | выпадающий список на `#4e4e4e` |
| `ytmusic-notification-text-renderer` | светлый тост, сливающийся со светлым фоном |
| `[player-fullscreened]` | белые контролы поверх обложки, ломаются при смене структуры |
| `ytmusic-player-page` | три слоя фона, белые вкладки, `#606060` у контейнера |
| `ytmusic-menu-navigation-item-renderer` | иконки `#f1f1f1`, текст тёмный |
| `.ytSpecButtonShapeNext*` | новые общие кнопки с литеральными цветами |
| `ytmusic-logo` | единственный способ получить тёмный wordmark — фильтр |
| `ytmusic-card-shelf-renderer:has(.immersive-background)` | карточка-обложка с белым текстом в оригинале |
| `.ytmusicMultiPageMenuRendererHost` | меню аватара: `#282828`, текст `#f1f1f1`, иконки `#fff` |
| `ytd-compact-link-renderer`, `ytd-account-item-renderer` | общие YouTube-компоненты с тёмными цветами |
| `.category-menu-item.ytmusic-settings-page` | выбранный пункт настроек: `#4e4e4e`, focus `#555` |
| `ytmusic-add-to-playlist-renderer` | карточки плейлистов используют белый текст collection-варианта |
| `ytmusic-tabs` | вкладки библиотеки: белый текст/подчёркивание, чёрный sticky-фон |
| `ytmusic-av-toggle` | `#212121` у контейнера и неактивной стороны, белый текст выбранной |
| `.background-gradient` | `background-size: 50vh` при высоте на всю страницу → нужен `no-repeat` |
| `ytd-comment-view-model`, `ytd-commentbox` | общие YouTube-комментарии: `#f1f1f1`/`#aaa`, тёмные placeholder'ы |
| `button.ytmusic-sort-filter-button-renderer` | белый текст и полупрозрачная белая «пилюля» Sort |
| `tp-yt-paper-tab.ytmusic-playlist-form` | вкладки General/Collaborate: `#fff`/`#909090` |
| `ytSpecButtonShapeNextMono.ytSpecButtonShapeNextFilled/Tonal` | белая заливка кнопки Cancel |
| `ytSpecTouchFeedbackShapeFill` | белый слой поверх mono-кнопок, перекрывает фон |
| `ytmusic-nav-bar #history-link` | белая иконка истории на светлой панели |
| `ytmusic-icon-badge-renderer.thumbnail` | Shuffle all: inline-фон `#1d1d1d` при тёмном значке |
| альбомные строки `[has-index]` | inline-переменная белого Play без подложки-обложки |
| `.ytSpecButtonShapeNextCallToAction*` | фиксированные синие `#3ea6ff`/`#263850`, заменяются парой «акцент/белый» |
| mono text/outline поверх обложки | глобальный тёмный цвет перекрывает белые контекстные токены; локально восстанавливается белый |
| `.ytListItemViewModelHost` и `.ytListItemViewModelTitle` в форме плейлиста | Collaborate: `#f1f1f1` задан и контейнеру, и самому тексту |
| `.ytSwitchShape*` в форме плейлиста | чёрный бегунок и белая активная дорожка; нужен светлый бегунок и акцентная дорожка |
| плавающие подписи dropdown | `#aaa`, исключая состояния ошибки |
| timestamp и Translate в комментариях | собственные endpoint-токены `#aaa`, независимо от родительского color |
| `ytmusic-player-bar[player-fullscreened]` | прозрачная панель теряет белые контролы на светлой обложке; локальная тёмная подложка только под toolbar |

## Контраст

Цели (WCAG 2.1 AA, обычный текст):

- основной текст ≥ 7:1 (на фоне новых палитр 11.13–13.97:1);
- вторичный текст ≥ 4.5:1 на всех непрозрачных поверхностях;
- disabled ≥ 3:1;
- акцент и бренд ≥ 4.5:1.

Проверка: DevTools → Lighthouse → Accessibility, либо вручную через
контраст-чекер. При добавлении пресета пересчитайте все четыре категории.

## Отладка в консоли

```js
// какие значения реально применились
getComputedStyle(document.documentElement).getPropertyValue('--ytmusic-background')
getComputedStyle(document.documentElement).getPropertyValue('--ytml-bg')

// временно выключить/включить тему без popup
document.documentElement.dataset.ytmlight = 'off'
document.documentElement.dataset.ytmlight = 'on'

// временно сменить пресет
document.documentElement.dataset.ytmlightPreset = 'warm'
```

Помните: `content.js` не перезаписывает атрибуты при каждом изменении DOM,
поэтому ручные правки в консоли живут до перезагрузки или до следующего
события `chrome.storage`.
