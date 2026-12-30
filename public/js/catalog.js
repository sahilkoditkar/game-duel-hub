// Single source of truth for the game list. Loaded by the server (require) and the
// browser (script tag). Add a game here, plus games/<id>.js and public/js/games/<id>-client.js.
(function (root) {
    const CATEGORIES = [
        { id: 'board', label: 'Board games' },
        { id: 'logic', label: 'Logic' },
        { id: 'words', label: 'Words and trivia' },
        { id: 'dice', label: 'Dice and cards' },
        { id: 'quick', label: 'Quick duels' }
    ];

    // minutes is a typical game length; rules are shown before and during play.
    // clientInit is the global function the client script defines.
    // special marks games whose constructor needs extra arguments from the GameManager.
    // seats is [fewest, most] players; two when left out.
    // timed games implement start()/pause()/resume() on the server.
    const GAMES = [
        // Board Strategy
        { id: 'tictactoe', label: 'Tic-Tac-Toe', category: 'board', tagline: 'Three in a row', clientInit: 'initTicTacToe', minutes: 1,
          rules: ['Take turns placing your mark.', 'Three in a row, column or diagonal wins.', 'A full board with no line is a draw.'] },
        { id: 'connectfour', label: 'Connect Four', category: 'board', tagline: 'Drop discs, line up four', clientInit: 'initConnectFour', minutes: 4,
          rules: ['Drop one disc per turn. It falls to the lowest free slot.', 'Line up four in any direction to win.'] },
        { id: 'gomoku', label: 'Gomoku', category: 'board', tagline: 'Five in a row on a big board', clientInit: 'initGomoku', minutes: 6,
          rules: ['Place one stone per turn anywhere on the board.', 'Five or more in a line wins, in any direction.'] },
        { id: 'ultimatettt', label: 'Ultimate Tic-Tac-Toe', category: 'board', tagline: 'Nine boards, one winner', clientInit: 'initUltimateTtt', minutes: 8,
          rules: ['Nine small boards make one big one. Win three small boards in a line.', 'The square you play in sends your opponent to the matching board.', 'If that board is finished, they can play anywhere.'] },
        { id: 'reversi', label: 'Reversi', category: 'board', tagline: 'Flip discs to claim the board', clientInit: 'initReversi', minutes: 8,
          rules: ['Trap a line of rival discs between two of yours to flip them.', 'Every move must flip at least one disc. No move means you miss a turn.', 'Most discs when nobody can move wins.'] },
        { id: 'checkers', label: 'Checkers', category: 'board', tagline: 'Jump and capture', clientInit: 'initCheckers', minutes: 10,
          rules: ['Move diagonally forward. Jump over a rival piece to capture it.', 'If you can capture, you must, and you keep jumping while you can.', 'Reach the far side to become a king, which moves both ways.', '40 moves each without a capture or an advance is a draw.'] },
        { id: 'mancala', label: 'Mancala', category: 'board', tagline: 'Sow stones, capture pits', clientInit: 'initMancala', minutes: 6,
          rules: ['Pick one of your pits. Its stones drop one by one to the right.', 'End in your store and you go again.', 'End in your own empty pit and you capture the stones opposite.', 'Most stones in store wins.'] },

        // Puzzle & Logic
        { id: 'dotsandboxes', label: 'Dots and Boxes', category: 'logic', tagline: 'Close boxes to score', clientInit: 'initDotsAndBoxes', minutes: 4,
          rules: ['Draw one line per turn.', 'Close a box and it is yours, and you go again.', 'Most of the nine boxes wins.'] },
        { id: 'sim', label: 'Sim', category: 'logic', tagline: 'Never close your own triangle', clientInit: 'initSim', minutes: 3,
          rules: ['Take turns colouring one line between two dots.', 'Make a triangle in your own colour and you lose.'] },
        { id: 'nim', label: 'Nim', category: 'logic', tagline: 'Never take the last stone', clientInit: 'initNim', minutes: 2,
          rules: ['Take as many stones as you like, all from one row.', 'Whoever takes the last stone loses.'] },
        { id: 'chomp', label: 'Chomp', category: 'logic', tagline: 'Bite the bar, dodge the poison', clientInit: 'initChomp', minutes: 2,
          rules: ['Bite a square and everything below and to the right goes with it.', 'The top-left square is poisoned. Whoever eats it loses.'] },
        { id: 'mastermind', label: 'Mastermind', category: 'logic', tagline: 'Crack the four-digit code', clientInit: 'initMastermind', special: 'mastermind', minutes: 4,
          rules: ['One player sets a secret 4-digit code. Digits can repeat.', 'The other has 4 guesses to crack it.', 'Each guess shows which digits are right, misplaced or absent.', 'Swap roles on the rematch.'] },
        { id: 'battleship', label: 'Battleship', category: 'logic', tagline: 'Sink the hidden fleet', clientInit: 'initBattleship', minutes: 6,
          rules: ['Fleets are placed for you: 5, 4, 3, 3 and 2 squares long.', 'Fire at the enemy grid. A hit earns another shot.', 'Sink the whole fleet to win.'] },
        { id: 'memory', label: 'Memory Match', category: 'logic', tagline: 'Find the pairs', clientInit: 'initMemory', minutes: 4,
          rules: ['Turn over two cards.', 'A pair is yours, and you go again.', 'Most pairs wins.'] },

        // Words & Trivia
        { id: 'hangman', label: 'Hangman', category: 'words', tagline: 'Same word, separate balloons', clientInit: 'initHangman', special: 'hangman', minutes: 3,
          rules: ['You both work on the same word. A right letter scores and you go again.', 'A wrong letter pops one of your six balloons and passes the turn.', 'Lose all your balloons and you are out. Otherwise the top score wins.'] },
        { id: 'wordchain', label: 'Word Chain', category: 'words', tagline: 'Last letter starts the next word', clientInit: 'initWordChain', special: 'wordchain', minutes: 4,
          rules: ['Play a word that starts with the last letter of the word before.', 'Three letters or more, and no repeats.', 'Run out of your 15 seconds and you lose.'] },
        { id: 'wordle', label: 'Wordle Race', category: 'words', tagline: 'Same secret word, first to solve wins', clientInit: 'initWordle', minutes: 3,
          rules: ['You both hunt the same five-letter word at the same time.', 'Six guesses each. First to find it wins.', 'You can see your rival\'s colours but not their letters.'] },
        { id: 'anagram', label: 'Anagram Duel', category: 'words', tagline: 'Nine letters, sixty seconds', clientInit: 'initAnagram', minutes: 1,
          rules: ['Make words of three letters or more from the nine tiles.', 'Each word scores its length.', 'You have 60 seconds.'] },
        { id: 'typing', label: 'Typing Race', category: 'words', tagline: 'Type the sentence first', clientInit: 'initTyping', minutes: 1,
          rules: ['Type the sentence exactly. Mistakes stop you until you fix them.', 'First to the end wins, or whoever is further along when time runs out.'] },
        { id: 'trivia', label: 'Trivia Duel', category: 'words', tagline: 'Ten questions, most right wins', clientInit: 'initTrivia', minutes: 3,
          rules: ['Ten questions, 15 seconds each.', 'You both answer, then see who was right.', 'Most right answers wins.'] },

        // Dice & Cards
        { id: 'snakes', label: 'Snakes and Ladders', category: 'dice', tagline: 'Up the ladders, first to 100', clientInit: 'initSnakes', minutes: 5,
          rules: ['Roll and move. Ladders take you up, snakes take you down.', 'A six rolls again.', 'Land on 100 exactly to win.'] },
        { id: 'pig', label: 'Pig', category: 'dice', tagline: 'Roll or hold, first to 50', clientInit: 'initPig', minutes: 3,
          rules: ['Roll as often as you dare. Rolls add up.', 'Roll a 1 and you lose the turn\'s points.', 'Hold to bank them. First to 50 wins.'] },
        { id: 'blackjack', label: 'Blackjack', category: 'dice', tagline: 'Beat the dealer, beat your rival', clientInit: 'initBlackjack', minutes: 4,
          rules: ['Get closer to 21 than your rival without going over.', 'Beating the dealer counts first, then the higher hand.', 'First to three rounds wins.'] },
        { id: 'rummy', label: 'Rummy', category: 'dice', tagline: 'Runs and sets, two to five players', clientInit: 'initRummy', minutes: 8, seats: [2, 5],
          rules: ['Take a card from either pile, then discard one.', 'Group all 13 cards into runs (same suit, in order) and sets (same rank, different suits).',
              'You need two runs, and one of them must have no joker.', 'Every card of the wild rank is a joker too.', 'First to finish wins. Everyone else counts the cards they could not use.'] },
        { id: 'bingo', label: 'Bingo', category: 'dice', tagline: 'Five lines before they get theirs', clientInit: 'initBingo', minutes: 4,
          rules: ['Take turns calling a number. It is crossed off both cards.', 'Rows, columns and diagonals count as lines.', 'First to five lines wins.'] },

        // Quick Duels
        { id: 'rps', label: 'Rock Paper Scissors', category: 'quick', tagline: 'Best of three', clientInit: 'initRps', minutes: 1,
          rules: ['Pick in secret. Both choices are shown together.', 'Rock beats scissors, scissors beat paper, paper beats rock.', 'First to two rounds wins.'] },
        { id: 'speedmath', label: 'Speed Math', category: 'quick', tagline: 'First correct answer wins the round', clientInit: 'initSpeedMath', minutes: 2,
          rules: ['You both see the same sum. First right answer takes the round.', 'One wrong answer locks you out until the next one.', 'First to three rounds wins.'] }
    ];

    const CATALOG = { CATEGORIES, GAMES };
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = CATALOG;
    } else {
        root.GAME_CATALOG = CATALOG;
    }
})(typeof window !== 'undefined' ? window : this);
