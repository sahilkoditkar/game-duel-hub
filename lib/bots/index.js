// gameType -> { move(state, bot), delay?(state, bot), key?(state), watch?(state, bot) }
//   key: when it changes, any pending decision is dropped and the bot thinks again.
module.exports = { ...require('./boards'), ...require('./others'), rummy: require('./rummy') };
