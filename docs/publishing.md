# Публикация в Chrome Web Store

## Что понадобится

- Аккаунт Google с включённой двухфакторной аутентификацией.
- Единоразовый регистрационный взнос разработчика: актуальная сумма
  показывается при регистрации в Dashboard.
- Публичная политика конфиденциальности: исходный текст в
  [privacy.md](privacy.md), перед публикацией нужен доступный пользователям URL.
- Скриншоты и иконки в требуемых размерах.
- Собранный ZIP: `python3 scripts/build.py`.

## Обязательные материалы

| Материал | Требование |
| --- | --- |
| Иконка магазина | 128×128 PNG (уже есть: `src/icons/icon128.png`) |
| Скриншоты | 1–5 шт., 1280×800 или 640×400, PNG/JPEG |
| Промо-плитка | 440×280, опционально, но заметно улучшает карточку |
| Короткое описание | до 132 символов (уже в `manifest.json`) |
| Подробное описание | функции, палитры, приватность |
| Категория | «Инструменты» или «Внешний вид» |
| Язык | английский для магазина; русский можно добавить вторым |

Скриншоты должны показывать реальную работу расширения. Для публикации
подготовьте кадры без личных данных и с правами на используемые изображения;
не выдавайте локальный тестовый стенд за интерфейс YouTube Music.
Требования к изображениям сверены с
[официальной документацией Chrome](https://developer.chrome.com/docs/webstore/images).

## Приватность и разрешения

В манифесте только одно разрешение — `storage`. В форме Privacy practices
нужно указать:

- расширение не собирает и не передаёт пользовательские данные;
- нет аналитики, рекламы и удалённых запросов;
- настройки хранятся локально/в синхронизации Chrome;
- доступ к сайту ограничен `https://music.youtube.com/*` и нужен только для
  внедрения CSS.

Обоснование доступа к сайту (permission justification):

> YTMLight injects a stylesheet into YouTube Music to override the site's
> dark-only color tokens. It does not read or transmit page content.

Для `storage`: сохраняются только включение темы, палитра и служебная
очередь этих настроек; кэш первого кадра также записывается в localStorage
сайта. Chrome может синхронизировать настройки через Google, если пользователь
включил синхронизацию браузера. Отдельной передачи данных расширением нет.
Заполняйте поля по
[инструкции Privacy practices](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy).

Single purpose:

> Provide a light color theme for YouTube Music.

Если в форме есть пункт «Remote code» — ответ **No**: весь код в пакете.

## Лицензия и исходники

Проект распространяется под **AGPL-3.0-only** — строго третья версия, без
автоматического перехода на будущие версии. Для публикации это означает:

- в листинге Chrome Web Store нужно указать ссылку на репозиторий с исходным
  кодом (поле «Website» или строка в описании);
- если вы публикуете изменённую сборку, она должна оставаться под AGPL, а
  исходники — быть доступны пользователям;
- нельзя добавлять проприетарные ассеты или закрытые зависимости, которые
  невозможно распространять по AGPL;
- иконки генерируются скриптом `scripts/make_icons.py` и уже входят в
  исходники, отдельных лицензий на них не требуется.

Полный текст — в `LICENSE`.

## Тексты листинга

Автор для листинга: **Artem Litvin (HiSER)**.

Короткое описание (≤132):

> A calm, eye-friendly light theme for YouTube Music. Pick Paper, Soft, or Warm
> and say goodbye to the dark UI.

Подробное описание (черновик):

```text
YouTube Music only ships a dark theme, and the high contrast is hard on the
eyes during long listening sessions. YTMLight adds a real light theme built on
the site's own design tokens, so text, icons, menus, and the player stay
consistent.

• Three palettes: Paper (pearl & iris), Soft (sage & teal), Warm (sand & clay)
• Instant on/off switch — no page reload needed
• Settings sync across devices when Chrome sync is enabled
• No tracking, no network requests, no remote code
• Only one permission: storage

The fullscreen player intentionally keeps white controls over album art for
readability. This extension is not affiliated with YouTube or Google.
```

## Сборка и загрузка

1. По отдельной команде владельца поднять версию в `manifest.json`.
2. Обновить `CHANGELOG.md`.
3. `python3 scripts/check.py`.
4. `python3 scripts/build.py`.
5. [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   → **New item** → загрузить `dist/ytmlight-<version>.zip`.
6. Заполнить листинг, скриншоты, privacy, обоснование разрешений.
7. Отправить на review.

Проверка архива:

```bash
unzip -l dist/ytmlight-1.1.0.zip
```

`manifest.json` должен быть в корне, без лишних `docs/`, `scripts/`, `dist/`.
`LICENSE` и `NOTICE` включаются в архив намеренно — этого требуют AGPL и
атрибуция.

## Сроки и ревью

- Срок проверки не гарантирован; ориентируйтесь на статус в Dashboard.
- Частые причины отклонения:
  - несоответствие описания функциональности;
  - отсутствие политики конфиденциальности при доступе к сайту;
  - скриншоты не соответствуют реальному UI;
  - запрос лишних разрешений.
- Если пришёл отказ — исправьте, поднимите версию и загрузите снова.

## Обновления

1. Изменения → тесты (`docs/testing.md`).
2. Bump `version` (SemVer: патч — фиксы, минор — новые пресеты/функции).
3. `CHANGELOG.md`.
4. `python3 scripts/build.py`.
5. Dashboard → **Package** → загрузить новый ZIP → **Submit for review**.

Пользователи получают обновление автоматически; `chrome.storage` сохраняется.

## После публикации

- Проверить установку из магазина в чистом профиле.
- Убедиться, что иконка и название отображаются корректно.
- Добавить ссылку на листинг в `README.md`.
- Завести issue-шаблон для сообщений о поломках вёрстки.
- Следить за отзывами: чаще всего просят ещё более тёплый оттенок или
  авто-переключение по системе.

## Локализация (следующий шаг)

Сейчас UI popup на английском. Для русского можно добавить
`_locales/ru/messages.json` и `default_locale` в манифест, затем заменить
строки в `popup.html` на `__MSG_*__`. Листинг магазина локализуется отдельно в
Dashboard.
