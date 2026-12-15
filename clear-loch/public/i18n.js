// Translate interface labels only. Project names, user drafts, messages and PTY output stay intact.
(() => {
  'use strict';
  const lang = localStorage.lang === 'en' ? 'en' : 'pl';
  const en = {
    'Sprawdź polecenie i wybierz odpowiedź. Każda decyzja trafia do wskazanego agenta.':
      'Review the command and select a response. Each decision goes to the agent shown.',
    'Opcja jest niedostępna.': 'That option is unavailable.',
    'Pytanie wygasło lub już rozstrzygnięte.': 'This request expired or has already been answered.',
    'Pytanie lub wybór zmieniły się. Sprawdź aktualne opcje.':
      'The request or selection has changed. Check the current options.',
    'Otwórz terminal': 'Open terminal',
    'Agent prosi o decyzję': 'Agent needs your decision',
    'Zezwól raz': 'Allow once',
    Odmów: 'Deny',
    'Na sesję': 'This session',
    Zgody: 'Approvals',
    'Obsługa zgód w tej sesji': 'Review requests in this session',
    'Automatyczna weryfikacja': 'Automatic review',
    'Pytaj mnie': 'Ask me',
    'Wybierz profil uprawnień bezpośrednio w terminalu Codexa.':
      'Choose a permission profile in the Codex terminal.',
    'Codex może zapisywać w projekcie. Dodatkowe prośby oceni osobny model. Może je odrzucić i zużyć dodatkowe tokeny.':
      'Codex can write to the project. A separate model reviews additional requests. It can deny them and use extra tokens.',
    'Codex może zapisywać w projekcie. Dodatkowe prośby będą trafiać do Ciebie.':
      'Codex can write to the project. You will review additional requests.',
    'Tylko ten Codex, do końca sesji. Sprawdź wynik w terminalu. Polityka organizacji może ograniczyć wybór.':
      'Only this Codex, for this session. Check the terminal for confirmation. Organization policies may limit this choice.',
    'Szacunek z ostatniego wywołania. Pasek pokazuje zajęte miejsce.':
      'Estimated from the latest call. The bar shows context used.',
    'Wiadomość do': 'Message to',
    'Dodaj screen': 'Attach image',
    'Wklej, przeciągnij lub wybierz obraz. PNG, JPG, WebP · do 8 obrazów.':
      'Paste, drop or select up to 8 PNG, JPEG or WebP images.',
    'Otwórz załączniki w nowym panelu': 'Open attachments in the updated dashboard',
    'Obrazy wyślij w zwykłej wiadomości.': 'Send images in a regular message.',
    'Wysyłanie…': 'Sending…',
    'Dodaj co najmniej jeden obraz.': 'Attach at least one image.',
    'Nie można zapisać obrazów w tej sesji.': 'Could not save images in this session.',
    'Brak aktywnych agentów w tej sesji.': 'There are no active agents in this session.',
    'Nie udało się dodać obrazów. Spróbuj ponownie.': 'Could not attach the images. Please try again.',
    'Skróć wiadomość, żeby zmieścić ścieżki obrazów.': 'Shorten the message to fit the image paths.',
    'Obejrzyj załączone obrazy z plików lokalnych.':
      'Inspect the attached images using these local file paths.',
    'Wklej obraz w nowym panelu.': 'Paste the image in the updated dashboard.',
    'Ten serwer wymaga aktualizacji, żeby przyjmować obrazy.': 'Update the server to attach images.',
    'Wszyscy w LOCH': 'Everyone in LOCH',
    Odbiorcy: 'Recipients',
    'Sprawdź dostarczenie': 'Check delivery',
    'Polecenie wyślij do jednego agenta.': 'Send a command to one agent at a time.',
    'Dopisz wskazówkę lub zmień kierunek pracy…': 'Send a hint or change direction…',
    'Twoja wiadomość': 'Your message',
    Wyślij: 'Send',
    'Wysłano do terminala': 'Sent to terminal',
    'Wybierz agenta': 'Select agent',
    Zużycie: 'Usage',
    Tokeny: 'Tokens',
    Kontekst: 'Context',
    Łącznie: 'Total',
    'Odczyt CLI': 'CLI reading',
    Odpowiedź: 'Output',
    'Bieżąca tura': 'Current turn',
    Pozostało: 'Remaining',
    'Brak odczytu': 'No data',
    Wznów: 'Resume',
    Moc: 'Effort',
    'Moc agenta': 'Agent effort',
    'Odczyty z CLI i logów. Sumy mogą obejmować tokeny z pamięci podręcznej.':
      'Readings from local CLIs and logs. Totals may include cached tokens.',
    'Ostatnie wejście': 'Last input',
    'tok. zajęte': 'tokens used',
    'Zajęty kontekst': 'Context used',
    'Model przy starcie': 'Initial model',
    'Wyślij polecenie': 'Send command',
    'Otwórz wybór w terminalu': 'Open the terminal picker',
    'CLI może zapamiętać wybór na kolejne sesje. Potwierdzenie zobaczysz w terminalu agenta.':
      'Your CLI may remember this choice for future sessions. Check the agent’s terminal for confirmation.',
    'Sprawdź treść wiadomości.': 'Check your message.',
    Ponów: 'Retry',
    'Odśwież podgląd': 'Refresh view',
    'Połącz terminal ponownie. Agent zachowa bieżącą pracę.':
      'Reconnect to the terminal. The agent will keep running.',
    'Połącz ponownie': 'Reconnect',
    'Uruchom agenta od nowa': 'Restart this agent',
    'Uruchom ponownie': 'Restart agent',
    'Bieżące polecenie może zostać przerwane. Nowy start może zużyć dodatkowy limit.':
      'The current command may be interrupted. Restarting may use additional quota.',
    'Tylko ten agent wystartuje ponownie w tym samym pokoju. Dostanie zadanie, załączniki oraz dostęp do rozmowy zespołu.':
      'Only this agent will restart in the same room with the task, attachments and access to the team conversation.',
    'Ten serwer uruchomi tylko wybranego agenta w osobnej sesji z zadaniem, załącznikami i ostatnimi wiadomościami. Reszta zespołu zostanie w obecnym pokoju.':
      'This server will restart only the selected agent in a separate session with the task, attachments and recent messages. The team stays in this room.',
    'Przywrócono widok terminala.': 'Reconnected the terminal view.',
    'Uruchamiam ponownie…': 'Restarting…',
    'Uruchomiono ponownie': 'Restarted',
    'Brak nowego tekstu od ': 'No new output for ',
    'Ostatnie dane terminala': 'Last terminal output',
    'Agent został uruchomiony ponownie. Odśwież terminal.': 'Agent restarted. Refresh the terminal.',
    'Ponowne uruchamianie agenta już trwa.': 'A restart is already in progress.',
    'Najpierw odpowiedz na pytanie agenta.': 'Please answer the agent’s question first.',
    'Agent nadal się zamyka. Spróbuj ponownie za chwilę.':
      'The agent is still stopping. Please try again shortly.',
    'Nie udało się ponownie uruchomić agenta.': 'Could not restart this agent.',
    'Zmienił się stan agenta. Sprawdź terminal.': 'The agent state changed. Check the terminal.',
    'Sprawdź połączenie z terminalem.': 'Check your terminal connection.',
    'Pokój zmienił się. Otwórz go ponownie.': 'The room has changed. Open it again.',
    'Sprawdź sesje przed kolejną próbą.': 'Check your sessions before retrying.',
    Zawsze: 'Always',
    'Zezwól na wszystko': 'Allow all',
    'Agent nie oferuje tej zgody przy tym pytaniu.': 'The agent does not offer this permission here.',
    'Wyszarzone opcje są niedostępne w tym pytaniu agenta.': 'This prompt does not offer the dimmed choices.',
    'Odpowiedz w terminalu': 'Answer in terminal',
    'Wysłano odpowiedź': 'Response sent',
    'Odpowiedź mogła już zostać wysłana. Sprawdź terminal.':
      'The answer may already have been sent. Check the terminal.',
    'Program pokazuje skrót. Pełne polecenie sprawdzisz w terminalu.':
      'The CLI shortened the command. Open the terminal to review it in full.',
    'Potwierdź szerszy dostęp': 'Confirm broader access',
    'Ta zgoda obowiązuje do końca sesji tego agenta.':
      'This permission applies until the end of this agent’s session.',
    'Potwierdź dokładny zakres zgody pokazany powyżej.':
      'Confirm the exact scope of the permission shown above.',
    'Program nie pokazuje pełnego wyboru. Użyj klawiszy w terminalu.':
      'The full menu is unavailable. Use the terminal keys.',
    'To pytanie ma już odpowiedź.': 'This request has already been answered.',
    Tak: 'Yes',
    Nie: 'No',
    'Nieobsługiwany poziom szczegółowości.': 'Unsupported response detail.',
    'Nieobsługiwany tryb wyszukiwania.': 'Unsupported search mode.',
    'Nieobsługiwane ograniczenie narzędzi.': 'Unsupported tool restriction.',
    'Nieprawidłowy identyfikator wiadomości.': 'Invalid message ID.',
    'Sprawdź instrukcje agenta.': 'Check the agent instructions.',
    'Sprawdź ustawienia modelu.': 'Check the model settings.',
    'Sprawdź kontekst sesji.': 'Check the session context.',
    'Wybierz sesję z tego projektu.': 'Choose a session from this project.',
    'Odłącz kontekst': 'Remove context',
    'Przejrzyj i edytuj kontekst': 'Review and edit context',
    'Kontekst poprzedniej sesji': 'Previous session context',
    'Starsze rozmowy': 'Earlier conversations',
    'Szukaj sesji': 'Search sessions',
    'Szukaj po nazwie, projekcie, agencie lub podsumowaniu': 'Search by title, project, agent or summary',
    Kontynuuj: 'Continue',
    'Ustawienia użyte przy starcie': 'Launch settings',
    'Nowa sesja otrzyma ten kontekst i wybrane screeny. Zgody pozostają w poprzedniej sesji.':
      'The new session gets this context and selected screenshots. Previous approvals do not carry over.',
    'Następny krok': 'Next step',
    Aktualizacja: 'Update',
    Pytanie: 'Question',
    Ustalenie: 'Agreement',
    Propozycja: 'Proposal',
    Blokada: 'Blocked',
    Wynik: 'Result',
    Potwierdzenie: 'Acknowledgment',
    Wiadomości: 'Messages',
    'Podsumowanie sesji': 'Session summary',
    'Ostatni wpis': 'Latest message',
    Szczegółowość: 'Verbosity',
    Internet: 'Web search',
    'Wyłączone narzędzia': 'Disabled tools',
    'Brakuje jednego z agentów tej sesji.': 'One of the agents from this session is unavailable.',
    'Zapisać ten skład i ustawienia jako domyślne dla projektu?':
      'Save this team and its settings as the project defaults?',
    'Przywrócono ustawienia zespołu.': 'Team settings restored.',
    'Przywróć ustawienia zespołu': 'Restore team settings',
    'Poprzednia sesja': 'Previous session',
    'Pierwotne zadanie': 'Original task',
    Załączniki: 'Attachments',
    Screeny: 'Screenshots',
    'Brak zapisanego polecenia. Możesz kontynuować na podstawie rozmowy.':
      'No saved prompt. You can continue from the conversation.',
    'Brakuje części załączników. Kontynuować z dostępnymi?':
      'Some attachments are missing. Continue with the remaining files?',
    'Kontynuuj pracę od ostatniego zapisanego etapu. Sprawdź najpierw aktualny stan projektu i otwarte sprawy.':
      'Continue from the last recorded step. Check the current project state and outstanding work first.',
    'Ostatnie wiadomości': 'Recent messages',
    wybór: 'selection',
    'Wczytaj starsze wiadomości': 'Load earlier messages',
    'Nowe zadanie': 'New task',
    Sesje: 'Sessions',
    Sesja: 'Session',
    'Do decyzji': 'Approvals',
    Projekty: 'Projects',
    'Importuj projekt': 'Import project',
    'Ostatnie sesje': 'Recent sessions',
    Ustawienia: 'Settings',
    'Łączenie…': 'Connecting…',
    'Zamknij menu': 'Close menu',
    'Otwórz menu': 'Open menu',
    'Studio VFX': 'VFX Studio',
    'Na żywo': 'Live',
    Zadanie: 'Task',
    'Nad czym pracujemy? Opisz cel, dodaj linki lub wklej screeny…':
      'What are we working on? Describe the goal, add links or paste screenshots…',
    'Przeciągnij screeny lub': 'Drop screenshots here or',
    'wybierz pliki': 'choose files',
    'PNG, JPG, WebP · do 10 MB na plik': 'PNG, JPG, WebP · up to 10 MB per file',
    Współpraca: 'Collaboration',
    'Tryb współpracy': 'Collaboration mode',
    Koordynacja: 'Coordinated',
    Równolegle: 'Parallel',
    'Tylko analiza': 'Analysis only',
    Zespół: 'Team',
    Podgląd: 'Preview',
    'Dodaj agenta': 'Add agent',
    'Kolejna instancja': 'Another instance',
    'Duet z poprzedniego panelu': 'Pair from the previous dashboard',
    'Usuń agenta': 'Remove agent',
    'Równoległe sesje': 'Parallel sessions',
    Język: 'Language',
    Polski: 'Polish',
    Angielski: 'English',
    'Uruchom zespół': 'Start team',
    'Uruchom duet': 'Start pair',
    'Uruchom agenta': 'Start agent',
    'Otwieram sesje…': 'Starting sessions…',
    'Każda sesja korzysta z limitu wybranego konta.':
      'Each session counts toward the selected account’s usage limit.',
    'Filtr sesji': 'Filter sessions',
    'Wszystkie projekty': 'All projects',
    'Bieżący projekt': 'Current project',
    Powiadomienia: 'Notifications',
    'LOCH wykrywa pytania w terminalach. Sprawdź treść w sesji i odpowiedz bezpośrednio agentowi.':
      'LOCH flags questions in agent terminals. Open the session to review the question and reply directly.',
    'Użyj ponownie': 'Reuse task',
    'Powiększ widok': 'Expand view',
    Zakończ: 'Stop',
    'Kliknij terminal, aby pisać': 'Click the terminal to type',
    'Agenci na komputerze': 'Local agents',
    'Wykryj ponownie': 'Scan again',
    'Wersja oznacza wykrycie programu. Logowanie i zgody odbywają się w jego terminalu.':
      'A version number means LOCH detected the app. Sign in and review permission requests in its terminal.',
    'Widok i powiadomienia': 'Display and notifications',
    'Czcionka terminala': 'Terminal font size',
    'Animowane połączenia': 'Animate connections',
    'Powiadomienia o decyzjach': 'Notify me when a decision is needed',
    Zamknij: 'Close',
    'Rola w zespole': 'Team role',
    'Identyfikator modelu': 'Model ID',
    'Tryb pracy': 'Mode',
    'Moc rozumowania': 'Reasoning effort',
    'Więcej szczegółów': 'Show more detail',
    'Zmiany dotyczą kolejnych sesji tego projektu.': 'Changes apply to future sessions in this project.',
    Anuluj: 'Cancel',
    'Zapisz ustawienia': 'Save settings',
    'Wybierz zaufany folder roboczy. Agenci zaczną pracę dopiero po uruchomieniu zadania.':
      'Choose a project folder you trust. Agents will only start working when you launch a task.',
    'Folder na komputerze': 'Local folder',
    'Pełna ścieżka do folderu': 'Full folder path',
    'Wybierz folder': 'Choose folder',
    Przeglądaj: 'Browse',
    Dom: 'Home',
    Pulpit: 'Desktop',
    'Folder wyżej': 'Parent folder',
    'Otwórz folder': 'Open folder',
    'Filtruj podfoldery': 'Filter subfolders',
    Podfoldery: 'Subfolders',
    'Wybierz ten folder': 'Select this folder',
    'Brak pasujących podfolderów.': 'No matching subfolders.',
    'Brak podfolderów.': 'No subfolders.',
    'Wczytuję foldery…': 'Loading folders…',
    'Wybierz folder wewnątrz dysku.': 'Open a folder on this drive.',
    'Wybór folderu otwiera się w osobnym oknie Windows. Jeśli go nie widzisz, użyj Alt+Tab.':
      'Windows opens a separate folder picker. Use Alt+Tab if you cannot see it.',
    'Anulowano wybór folderu.': 'Folder selection cancelled.',
    'Okno Windows nie odpowiedziało. Możesz wkleić ścieżkę z Eksploratora.':
      'The Windows dialog did not respond. You can paste a path from Explorer.',
    'Nazwa w LOCH': 'Name in LOCH',
    'Domyślnie nazwa folderu': 'Defaults to the folder name',
    'Dodaj projekt': 'Add project',
    'Kopiuj ścieżkę': 'Copy path',
    'Pokaż sesje': 'Show sessions',
    'Podgląd obrazu': 'Image preview',
    'Zakończyć sesję agenta?': 'End this agent’s session?',
    Wróć: 'Go back',
    'Zakończ sesję': 'End session',

    'Kod i integracja': 'Coding and integration',
    'Analiza i weryfikacja': 'Analysis and verification',
    'Referencje i obrazy': 'References and images',
    'Przegląd kodu': 'Code review',
    'Bez rozumowania': 'None',
    Niska: 'Low',
    Średnia: 'Medium',
    Wysoka: 'High',
    'Bardzo wysoka': 'Very high',
    Maksymalna: 'Maximum',
    Otwarta: 'Running',
    'Czeka na Ciebie': 'Waiting for you',
    'Starsza sesja': 'Legacy session',
    Archiwum: 'Archived',
    'Błąd startu': 'Failed to start',
    Zakończona: 'Ended',
    'Operacja się nie udała.': 'The operation failed.',
    'Sprawdź połączenie z LOCH.': 'Check your connection to LOCH.',
    'Skopiowano ścieżkę.': 'Path copied.',
    'Włącz agenta w zespole.': 'Enable an agent to get started.',
    Szczegóły: 'Details',
    'Brak programu': 'Not installed',
    Włącz: 'Enable',
    z: 'of',
    'Pierwszy agent koordynuje pracę. Pozostali sprawdzają rozwiązanie.':
      'The first agent coordinates the work. The others review the solution.',
    'Agenci dzielą zadanie i pracują równolegle nad osobnymi plikami.':
      'Agents split the task and work on separate files in parallel.',
    'Zespół porównuje propozycje i opisuje ryzyka. Bez zmian w projekcie.':
      'The team compares proposals and identifies risks without changing the project.',
    'Agent pracuje samodzielnie i publikuje wynik w kanale LOCH.':
      'The agent works independently and posts the result in the LOCH channel.',
    'Domyślny z CLI': 'CLI default',
    'Inny model…': 'Custom model…',
    Domyślna: 'Default',
    'Ustawia model': 'Set by model',
    Standardowy: 'Standard',
    Planowanie: 'Planning',
    'Tylko odczyt': 'Read-only',
    'Brak osobnej opcji w tym CLI.': 'This CLI has no separate setting for this.',
    'Bardziej szczegółowe odpowiedzi modelu.': 'Get more detailed responses from the model.',
    'Pełniejszy zapis działań w terminalu.': 'Show more activity in the terminal.',
    'Wpisz identyfikator modelu.': 'Enter a model ID.',
    Instalacja: 'Install',
    'Folder niedostępny. Sprawdź ścieżkę projektu.': 'Folder unavailable. Check the project path.',
    'Powiększ screen': 'Enlarge screenshot',
    'Usuń screen': 'Remove screenshot',
    'Maksymalnie 8 screenów.': 'You can attach up to 8 screenshots.',
    'Wybierz PNG, JPG lub WebP.': 'Choose a PNG, JPG or WebP file.',
    'Limit to 10 MB na plik i 32 MB łącznie.': 'The limit is 10 MB per file and 32 MB in total.',
    'Nie można odczytać obrazu': 'Cannot read image',
    'Wybierz obraz do 32 megapikseli.': 'Choose an image up to 32 megapixels.',
    'Dodaj screen ponownie.': 'Attach the screenshot again.',
    'Brak sesji w tym widoku.': 'No sessions in this view.',
    'Sprawdź terminal': 'Check the terminal',
    'Nie wykryto pytań oczekujących na odpowiedź.': 'No questions are waiting for an answer.',
    'Włącz powiadomienia dla tej strony w ustawieniach przeglądarki.':
      'Allow notifications for this site in your browser settings.',
    'Wycisz powiadomienia': 'Mute notifications',
    'Włącz powiadomienia': 'Enable notifications',
    'Połączono lokalnie': 'Connected locally',
    'Agent czeka na decyzję w projekcie': 'An agent needs your input in',
    'Brak połączenia': 'Disconnected',
    'Obok siebie': 'Side by side',
    Rozmowa: 'Chat',
    'Starszy kanał': 'Legacy channel',
    'Podgląd wcześniejszej rozmowy. Zgody obsłuż w pierwotnych oknach agentów.':
      'This is a past conversation. Review permission requests in the original agent windows.',
    'Brakuje obrazu': 'Missing image',
    'Poczekaj na załadowanie screenów.': 'Wait for the screenshots to load.',
    'Zastąpić bieżący szkic opisem i screenami tej sesji?':
      'Replace your draft with this session’s task and screenshots?',
    Otwórz: 'Open',
    'Program się nie uruchomił. Sprawdź jego instalację w ustawieniach.':
      'The app failed to start. Check its installation in Settings.',
    'Tu pojawią się wiadomości z kanału LOCH.': 'Messages from the LOCH channel will appear here.',
    'Nie wysłano danych. Sprawdź połączenie z terminalem.':
      'Could not send input. Check the terminal connection.',
    'Koniec · kod': 'Exit code',
    'Zatrzymasz pracę': 'This will stop',
    '. Pozostali agenci mogą pracować dalej.': '. Other agents can keep working.',
    Niewykryty: 'Not detected',
    Konfiguruj: 'Configure',
    'Uruchom LOCH ponownie': 'Restart LOCH',

    'Błędny format lub za dużo danych.': 'Invalid format or too much data.',
    'Nie udało się odczytać danych.': 'Could not read the data.',
    'Wpisz pełną ścieżkę do projektu.': 'Enter the full project path.',
    'Odśwież formularz.': 'Refresh the form.',
    'Sesja już istnieje.': 'This session already exists.',
    'Zmieniono ścieżkę projektu. Zaimportuj go ponownie.':
      'The project path changed. Import the project again.',
    'Podaj zadanie do 5000 znaków.': 'Enter a task of up to 5,000 characters.',
    'Wybierz tryb zespołu.': 'Choose a collaboration mode.',
    'Wybierz co najmniej jednego agenta.': 'Select at least one agent.',
    'Limit 16 sesji. Zakończ jedną z nich.': 'You can run up to 16 sessions. End a session first.',
    'Okno wyboru jest już otwarte lub niedostępne.': 'The folder picker is already open or unavailable.',
    'Ten agent jest niedostępny.': 'This agent is unavailable.',
    'Brak agenta w tym zadaniu.': 'This agent is not part of this task.',
    'Ten terminal jest już niedostępny.': 'This terminal is no longer available.',
    'Nieznana operacja.': 'Unknown operation.',
    'Odśwież okno LOCH.': 'Refresh the LOCH window.',
    'Operacja się nie udała. Sprawdź dostęp do katalogu i stan sesji.':
      'The operation failed. Check folder permissions and session status.',
    'Niepoprawne dane.': 'Invalid data.',
    'Podaj pełną ścieżkę do lokalnego folderu.': 'Enter the full path to a local folder.',
    'Wybierz folder na dysku lokalnym.': 'Choose a folder on a local drive.',
    'Nie ma takiego folderu lub brakuje dostępu.':
      'This folder does not exist or you lack permission to open it.',
    'Wybierz konkretny folder projektu.': 'Choose a project folder.',
    'Możesz dodać do 8 obrazów.': 'You can attach up to 8 images.',
    'Uszkodzony obraz.': 'The image is damaged.',
    'Limit to 10 MB na obraz i 32 MB łącznie.': 'The limit is 10 MB per image and 32 MB in total.',
    'Dozwolone są pliki PNG, JPG i WebP.': 'Only PNG, JPG and WebP files are supported.',
    'Sprawdź zespół.': 'Check the team settings.',
    'Nieznany lub powtórzony agent.': 'Unknown or duplicate agent.',
    'Osiągnięto limit 100 lokalnych projektów.': 'You’ve reached the limit of 100 local projects.',
    'Podaj nazwę projektu do 80 znaków.': 'Enter a project name of up to 80 characters.',
    'Nie znaleziono projektu.': 'Project not found.',
    'Nie znaleziono sesji.': 'Session not found.',
    'Brak obrazu.': 'Image not found.',
    'Najpierw zainstaluj wybranego agenta.': 'Install the selected agent first.',
    'Niepoprawna nazwa modelu.': 'Invalid model name.',
    'Model nie obsługuje tego poziomu wysiłku.': 'This model does not support that reasoning effort.',
    'Nieobsługiwany tryb pracy.': 'Unsupported mode.',
    'Nieobsługiwany tryb szczegółowy.': 'Verbose mode is not supported.',
    'Niepoprawna treść zadania.': 'Invalid task description.',
    'Niepoprawna ścieżka obrazu.': 'Invalid image path.',
    'Nieznany agent.': 'Unknown agent.',
    'Nieprawidłowy rozmiar terminala.': 'Invalid terminal size.',
    'Brak programu lub błędne argumenty.': 'Missing program or invalid arguments.',
    'Nieprawidłowe dane wejściowe terminala.': 'Invalid terminal input.',
  };

  function translate(label) {
    if (Object.hasOwn(en, label)) return en[label];
    if (/^\d+ z \d+$/.test(label)) return label.replace(' z ', ' of ');
    const stop = label.match(/^Zatrzymasz pracę (.+)\. Pozostali agenci mogą pracować dalej\.$/);
    if (stop) return 'This will stop ' + stop[1] + '. Other agents can keep working.';
    const heading = label.match(/^(Ustawienia|Do decyzji|Na żywo|Starszy kanał)( ·.*)$/);
    if (heading) return en[heading[1]] + heading[2];
    if (label.startsWith('Czeka na Ciebie '))
      return label.replace('Czeka na Ciebie ', 'Waiting for your input · ');
    const prefix = label.match(
      /^(Sesja|Powiększ screen|Usuń screen|Koniec · kod|Włącz|Nie można odczytać obrazu|Brakuje obrazu|Agent czeka na decyzję w projekcie|Usuń agenta|Dodaj agenta|Kolejna instancja)( .+)$/,
    );
    return prefix ? en[prefix[1]] + prefix[2] : label;
  }
  function t(text) {
    if (lang !== 'en' || typeof text !== 'string') return text;
    const label = text.trim();
    return label ? text.replace(label, () => translate(label)) : text;
  }

  const initialized = new WeakSet();
  function apply(root = document) {
    if (root === document) document.documentElement.lang = lang;
    if (lang !== 'en' || initialized.has(root)) return;
    initialized.add(root);
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const label = t(node.data);
        if (label !== node.data) node.data = label;
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.matches('script,style,template,[translate="no"],[contenteditable]')) return;
        for (const attr of ['title', 'placeholder', 'aria-label', 'alt', 'label']) {
          if (node.hasAttribute(attr)) node.setAttribute(attr, t(node.getAttribute(attr)));
        }
        if (node.matches('input,textarea')) return;
      }
      for (const child of node.childNodes) visit(child);
    }
    visit(root);
  }
  window.I18N = { lang, t, apply };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => apply(), { once: true });
  else apply();
})();
