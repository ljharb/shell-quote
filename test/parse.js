'use strict';

var test = require('tape');
var parse = require('../').parse;
var quote = require('../').quote;

test('parse shell commands', function (t) {
	t.same(parse(''), [], 'parses an empty string');

	t['throws'](
		function () { parse('${}'); },
		Error,
		'empty substitution throws'
	);
	t['throws'](
		function () { parse('${'); },
		Error,
		'incomplete substitution throws'
	);

	t.same(parse('a \'b\' "c"'), ['a', 'b', 'c']);
	t.same(
		parse('beep "boop" \'foo bar baz\' "it\'s \\"so\\" groovy"'),
		['beep', 'boop', 'foo bar baz', 'it\'s "so" groovy']
	);
	t.same(parse('a b\\ c d'), ['a', 'b c', 'd']);
	t.same(parse('\\$beep bo\\`op'), ['$beep', 'bo`op']);
	t.same(parse('echo "foo = \\"foo\\""'), ['echo', 'foo = "foo"']);
	t.same(parse(''), []);
	t.same(parse(' '), []);
	t.same(parse('\t'), []);
	t.same(parse('a"b c d"e'), ['ab c de']);
	t.same(parse('a\\ b"c d"\\ e f'), ['a bc d e', 'f']);
	t.same(parse('a\\ b"c d"\\ e\'f g\' h'), ['a bc d ef g', 'h']);
	t.same(parse("x \"bl'a\"'h'"), ['x', "bl'ah"]);

	// inside single quotes everything is literal, so a backslash does not escape
	// the closing quote and a quoted token must end at its first closing quote
	t.same(parse("'\\' '\\'"), ['\\', '\\'], 'single-quoted backslashes parse as two separate tokens');
	t.same(parse("'\\'\\''"), ["\\'"], 'single-quoted backslash joined with an escaped quote');
	t.same(parse(quote(['\\', '\\'])), ['\\', '\\'], 'quote/parse round-trips a pair of backslashes');
	t.same(parse("x bl^'a^'h'", {}, { escape: '^' }), ['x', "bl'a'h"]);
	t.same(parse('abcH def', {}, { escape: 'H' }), ['abc def']);

	t.deepEqual(parse('# abc  def  ghi'), [{ comment: ' abc  def  ghi' }], 'start-of-line comment content is unparsed');
	t.deepEqual(parse('xyz # abc  def  ghi'), ['xyz', { comment: ' abc  def  ghi' }], 'comment content is unparsed');

	t.deepEqual(parse('-x "" -y'), ['-x', '', '-y'], 'empty string is preserved');

	t.same(
		parse('2;b', {}, { escape: 'd' }),
		[{ op: '2;b' }],
		'control char in unquoted context mid-token with regex-special escape returns op'
	);

	t.end();
});

test('single quotes are literal', function (t) {
	t.same(parse("'\\'\\'"), ["\\'"], 'close-escape-reopen produces a quote after a quoted backslash');
	t.same(parse("'a'\\''b'"), ["a'b"], 'close-escape-reopen embeds a quote mid-word');
	t.same(parse("'\\'x"), ['\\x'], 'bareword joins a preceding quoted backslash');
	t.same(parse("a'\\'b"), ['a\\b'], 'quoted backslash joins surrounding barewords');
	t.same(parse("''"), [''], 'empty single quotes produce an empty token');
	t.same(parse("''a''"), ['a'], 'empty single quotes join adjacent content');
	t.same(parse("'*'"), ['*'], 'quoted glob char is a plain string, not a glob');

	t.end();
});

test('backslash escapes inside double quotes', function (t) {
	t.same(parse('"a \\` b"'), ['a ` b'], 'an escaped backtick is a plain backtick');
	t.same(parse('"a\\\nb"'), ['ab'], 'a backslash-newline is removed');
	t.same(parse('"\\\n"'), [''], 'only a backslash-newline is an empty string');
	t.same(parse('"a\nb"'), ['a\nb'], 'a newline without a backslash is kept');
	t.same(parse('"a\\\\\nb"'), ['a\\\nb'], 'an escaped backslash does not escape the newline after it');
	t.same(parse('"\\a\\*\\\'\\!"'), ['\\a\\*\\\'\\!'], 'a backslash before any other character is kept');
	t.same(parse("'a\\`b\\\nc'"), ['a\\`b\\\nc'], 'single quotes keep the backslashes');
	t.same(parse('"a^`b^\nc"', {}, { escape: '^' }), ['a`bc'], 'a custom escape character works the same way');
	t.same(parse(quote(["it's `x`"])), ["it's `x`"], 'quote/parse round-trips a backtick with a single quote');

	t.end();
});

test('escaped glob characters are literal', function (t) {
	t.same(parse('\\*'), ['*'], 'an escaped `*` is a plain string, not a glob');
	t.same(parse('\\?'), ['?'], 'an escaped `?` is a plain string, not a glob');
	t.same(parse('a\\*b\\?c'), ['a*b?c'], 'escaped glob characters inside a word stay literal');
	t.same(parse('echo \\* \\?'), ['echo', '*', '?'], 'escaped glob characters in separate words');
	t.same(parse('^*', {}, { escape: '^' }), ['*'], 'escaped with a custom escape');
	t.same(parse('\\*"*"'), ['**'], 'an escaped and a quoted glob character');
	t.equal(parse('\\**')[0].op, 'glob', 'an unescaped glob character after an escaped one still makes a glob');
	t.equal(parse('\\\\*')[0].op, 'glob', 'an escaped backslash does not escape the glob character after it');

	t.end();
});

test('quote/parse round-trips glob characters', function (t) {
	var values = ['*', '?', 'a*b', 'a?b', '*?', 'a b*', '~*', '*}', '[*]'];
	t.same(parse(quote(values)), values, 'quoted glob characters stay strings after parse');

	t.end();
});

test('unmatched single quotes', function (t) {
	// real shells reject unterminated quotes; parse is lenient, and these pin the shape of that leniency
	t.same(parse("'"), [], 'a lone quote is dropped');
	t.same(parse("'a"), ['a'], 'an unterminated quote keeps its content');
	t.same(parse("a'b"), ['a', 'b'], 'an unmatched quote mid-word splits the token');

	t.end();
});

test('an escaped backslash does not escape the character after it', function (t) {
	t.same(parse('a\\\\ b'), ['a\\', 'b'], 'a space after an escaped backslash separates words');
	t.same(parse('a\\\\;echo b'), ['a\\', { op: ';' }, 'echo', 'b'], 'a `;` after an escaped backslash is an operator');
	t.same(parse('x\\\\|cat'), ['x\\', { op: '|' }, 'cat'], 'a `|` after an escaped backslash is an operator');
	t.same(parse('a\\\\"b c"'), ['a\\b c'], 'a `"` after an escaped backslash opens a quoted string');
	t.same(parse('"a\\\\" b'), ['a\\', 'b'], 'an escaped backslash does not escape a closing `"`');
	t.same(parse('"a\\\\" "b"'), ['a\\', 'b'], 'a double-quoted string ends at its first unescaped `"`');
	t.same(parse('"a\\\\";echo "b"'), ['a\\', { op: ';' }, 'echo', 'b'], 'a `;` after a closing `"` is an operator');
	t.same(parse('"a\\\\\\"b" c'), ['a\\"b', 'c'], 'an escaped backslash then an escaped `"` inside double quotes');
	t.same(parse('\\\\\\ y'), ['\\ y'], 'an escaped backslash then an escaped space');
	t.same(
		parse('dir "C:\\Program Files\\"', {}, { escape: '^' }),
		['dir', 'C:\\Program Files\\'],
		'with a custom escape, a backslash before a closing `"` is literal'
	);

	t.end();
});

test('a backslash-newline inside a variable reference inside double quotes', function (t) {
	var env = { F: 'f', FOO: 'foo' };

	t.same(parse('"$F\\\nOO"', env), ['foo'], 'in the middle of the name');
	t.same(parse('"$\\\nFOO"', env), ['foo'], 'before the name');
	t.same(parse('"${F\\\nOO}"', env), ['foo'], 'in the middle of a name in braces');
	t.same(parse('"$\\\n{FOO}"', env), ['foo'], 'before the opening brace');
	t.same(parse('"$F^\nOO"', env, { escape: '^' }), ['foo'], 'with a custom escape character');
	t.same(parse('"$F\\\\\nOO"', env), ['f\\\nOO'], 'an escaped backslash does not escape the newline after it');
	t.same(parse('"\\$F\\\nOO"', env), ['$FOO'], 'an escaped `$` is still literal');

	t.end();
});

test('an unquoted backslash-newline is a line continuation', function (t) {
	var env = { F: 'f', FOO: 'foo' };

	t.same(parse('a\\\nb'), ['ab'], 'joins the two halves of a word');
	t.same(parse('a \\\n b'), ['a', 'b'], 'between words, adds no empty word');
	t.same(parse('\\\n'), [], 'alone, is nothing');
	t.same(parse('x\\\n"y"'), ['xy'], 'joins a bare word to a quoted one');
	t.same(parse('a\\\\\nb'), ['a\\', 'b'], 'an escaped backslash does not escape the newline after it');
	t.same(parse('a |\\\n| b'), ['a', { op: '||' }, 'b'], 'joins the two halves of an operator');
	t.same(parse('$F\\\nOO ${F\\\nOO} $\\\nFOO', env), ['foo', 'foo', 'foo'], 'joins a variable name');
	t.same(parse('$\\\n\'a\\tb\''), ['a\tb'], 'joins the start of an ANSI-C quote');

	t.same(parse('a\\\n#b'), ['a#b'], 'a `#` that continues a word is not a comment');
	t.same(parse('a \\\n\\\n#b'), ['a', { comment: 'b' }], 'a `#` that starts a word is a comment');
	t.same(parse('a #b\\\nc'), ['a', { comment: 'b\\' }, 'c'], 'a comment is not continued');
	t.same(parse('#it\'s\na\\\nb \'c\''), [{ comment: 'it\'s' }, 'ab', 'c'], 'a quote in a comment is not a quote');
	t.same(parse('\'a\\\nb\''), ['a\\\nb'], 'single quotes keep both characters');
	t.same(parse('$\'a\\\nb\''), ['a\\\nb'], 'ANSI-C quotes keep both characters');
	t.same(parse('$$\'a\\\nb\\\''), ['a\\\nb\\'], 'a quote after `$$` is a single quote');

	t.same(parse('a^\nb', {}, { escape: '^' }), ['ab'], 'a custom escape character works the same way');
	t.same(parse('a\\\nb', {}, { escape: '^' }), ['a\\', 'b'], 'a backslash is ordinary with a custom escape');
	t.same(parse('a$F\\\nOO', { FOO: '1 2' }, { splitUnquoted: true }), ['a1', '2'], 'works with `splitUnquoted`');

	t.end();
});

test('double-quoted strings stay linear with a custom escape', function (t) {
	// a double-quote pattern that ignores the custom escape rescans to the end at every `"`
	var input = new Array(1e5 + 1).join('\\"');
	t.same(parse(input, {}, { escape: '^' }), [new Array(1e5 + 1).join('\\')], 'one word of backslashes');

	t.end();
});

test('nested parameter expansion', function (t) {
	t.same(parse('${a${b}c}'), [''], 'a nested ${} is consumed as one substitution, not split at the first }');
	t.same(parse('${a${b}}'), [''], 'a nested ${} at the end is consumed as one substitution');
	t.same(parse('${foo{bar}'), [''], 'a lone { that is not part of a nested ${} does not change brace depth');
	t.same(
		parse('level=${levels[$RANDOM%${#levels[@]}]}'),
		['level='],
		'a nested array-index expansion is consumed whole, without leaking a partial token'
	);

	t.end();
});

test('splitUnquoted: field-splits unquoted variable expansion (#1)', function (t) {
	var env = { T: 'c d', E: '', S: '  c   d  ', W: '   ' };
	var opts = { splitUnquoted: true };

	t.same(parse('test a b $T', env, opts), ['test', 'a', 'b', 'c', 'd'], 'unquoted expansion splits into separate tokens');
	t.same(parse('a$T', env, opts), ['ac', 'd'], 'the first field joins the preceding text');
	t.same(parse('$T x', env, opts), ['c', 'd', 'x'], 'the last field is a token of its own');
	t.same(parse('x${T}y', env, opts), ['xc', 'dy'], 'fields join text on both sides');
	t.same(parse('$S', env, opts), ['c', 'd'], 'leading, trailing, and repeated whitespace collapses');
	t.same(parse('a$S', env, opts), ['a', 'c', 'd'], 'leading whitespace closes the preceding field');
	t.same(parse('$W', env, opts), [], 'an all-whitespace expansion produces no tokens');
	t.same(parse('a$W b', env, opts), ['a', 'b'], 'an all-whitespace expansion just separates fields');
	t.same(parse('$E', env, opts), [], 'an empty unquoted expansion produces no token');
	t.same(parse('"$T"', env, opts), ['c d'], 'a quoted expansion is never split');
	t.same(parse('-x "" -y', env, opts), ['-x', '', '-y'], 'a quoted empty string is still preserved');
	t.same(parse('a $F b', function () { return 'c d'; }, opts), ['a', 'c', 'd', 'b'], 'the env-function path splits too');

	t.same(parse('test a b $T', env), ['test', 'a', 'b', 'c d'], 'without the option, unquoted expansion is not split');

	t.end();
});

test('splitUnquoted: preserve quoted empty fields next to delimiters', function (t) {
	var env = { T: 'a ', L: ' b', W: ' ', E: '' };
	var opts = { splitUnquoted: true };

	t.same(parse('$T""', env, opts), ['a', ''], 'empty double quotes after a trailing delimiter');
	t.same(parse("''$L", env, opts), ['', 'b'], 'empty single quotes before a leading delimiter');
	t.same(parse('$T""$L', env, opts), ['a', '', 'b'], 'empty quotes between two split expansions');
	t.same(parse('$T"$E"', env, opts), ['a', ''], 'a quoted empty expansion after a delimiter');
	t.same(parse("$T''$W", env, opts), ['a', ''], 'trailing whitespace preserves the quoted empty field');
	t.same(parse("$T$''", env, opts), ['a', ''], 'an empty ANSI-C string after a delimiter');
	t.same(parse('${T}""', { T: 'a:' }, { splitUnquoted: ':' }), ['a', ''], 'empty quotes after a non-whitespace delimiter');
	t.same(parse('""$T', env, opts), ['a'], 'quotes in an earlier field do not add a trailing empty field');

	t.end();
});

test('splitUnquoted: a string value is a custom IFS (#1)', function (t) {
	function o(ifs) { return { splitUnquoted: ifs }; }

	t.same(parse('${V}', { V: 'a:b' }, o(':')), ['a', 'b'], 'a non-whitespace IFS char splits fields');
	t.same(parse('${V}', { V: 'a::b' }, o(':')), ['a', '', 'b'], 'adjacent non-whitespace delimiters yield an empty field');
	t.same(parse('${V}', { V: ':a:' }, o(':')), ['', 'a'], 'a leading delimiter yields a leading empty; a trailing one does not');
	t.same(parse('${V}', { V: 'a::' }, o(':')), ['a', ''], 'a trailing double delimiter yields one empty field');
	t.same(parse('${V}', { V: ':' }, o(':')), [''], 'a lone delimiter yields a single empty field');
	t.same(parse('${V}', { V: '::' }, o(':')), ['', ''], 'two delimiters yield two empty fields');
	t.same(parse('${V}${W}', { V: 'a:', W: ':b' }, o(':')), ['a', '', 'b'], 'delimiters spanning an expansion boundary merge into one run');
	t.same(parse('a${V}${W}z', { V: ':x:', W: ':y:' }, o(':')), ['a', 'x', '', 'y', 'z'], 'fields join literal text on both sides across expansions');
	t.same(parse('${V}', { V: 'a : b' }, o(' :')), ['a', 'b'], 'whitespace around a non-whitespace delimiter is absorbed');
	t.same(parse('${V}', { V: 'a b:c' }, o(' :')), ['a', 'b', 'c'], 'mixed IFS: whitespace and non-whitespace each delimit');
	t.same(parse('${V}', { V: 'a,b' }, o(',')), ['a', 'b'], 'any character can be the IFS');
	t.same(parse('${V}', { V: 'a b' }, o('')), ['a b'], 'an empty IFS string disables splitting');

	t.end();
});

test('splitUnquoted: each field of a word with a glob is kept', function (t) {
	var opts = { splitUnquoted: true };
	/** @param {string} pattern */
	function glob(pattern) { return { op: 'glob', pattern: pattern }; }

	t.same(parse('rm $T/*.js', { T: 'src lib' }, opts), ['rm', 'src', glob('lib/*.js')], 'a glob after an expansion');
	t.same(parse('ls *$T', { T: 'c d' }, opts), ['ls', glob('*c'), 'd'], 'a glob before an expansion');
	t.same(parse('*$T?', { T: 'c d e' }, opts), [glob('*c'), 'd', glob('e?')], 'a glob on both sides');
	t.same(parse('$S*', { S: 'c ' }, opts), ['c', glob('*')], 'trailing whitespace closes the field before the glob');
	t.same(parse('*$S', { S: ' c' }, opts), [glob('*'), 'c'], 'leading whitespace closes the glob');
	t.same(parse('*$S', { S: ' ' }, opts), [glob('*')], 'an all-whitespace expansion adds no field');
	t.same(parse('*$V', { V: '::b' }, { splitUnquoted: ':' }), [glob('*'), '', 'b'], 'an empty field after a glob is not a glob');
	t.same(parse('$V*', { V: ':a:' }, { splitUnquoted: ':' }), ['', 'a', glob('*')], 'custom IFS, before a glob');
	t.same(parse('*$V', { V: 'a::' }, { splitUnquoted: ':' }), [glob('*a'), ''], 'custom IFS, with trailing delimiters');
	t.same(parse('"$T"*', { T: 'c d' }, opts), [glob('c d*')], 'a quoted expansion is not split');
	t.same(parse('$T*', { T: 'c d' }), [glob('c d*')], 'without the option, the word is one glob');

	t.end();
});

test('parse stays linear in token count (GHSA-395f-4hp3-45gv)', function (t) {
	// the old concat-in-reduce finalizer was O(n^2): this many tokens took
	// ~minutes, so under the unfixed code this test hangs rather than passes
	var n = 2e5;
	var input = new Array(n + 1).join('x '); // avoid String#repeat for old engines

	var words = parse(input);
	t.equal(words.length, n, 'every token is returned');
	t.equal(words[0], 'x', 'first token is correct');
	t.equal(words[n - 1], 'x', 'last token is correct');

	var withEnv = parse(input, function () { return 'v'; });
	t.equal(withEnv.length, n, 'env-function path returns every token');

	t.end();
});

test('ANSI-C quoting', function (t) {
	t.same(parse('$\'\''), [''], 'empty ANSI-C string');
	t.same(parse('$\'abc\''), ['abc'], 'plain ANSI-C string');
	t.same(parse('echo $\'it\\\'s\''), ['echo', 'it\'s'], 'an escaped quote does not end the string');
	t.same(parse('$\'{"a":"${field}"}\''), ['{"a":"${field}"}'], 'variables are not expanded');
	t.same(parse('$\'$HOME\'', { HOME: '/home/robot' }), ['$HOME'], 'env is not consulted');
	t.same(parse('$\'cost is $5\''), ['cost is $5'], 'no word splitting, no expansion');
	t.same(parse('foo$\'\\n\'bar'), ['foo\nbar'], 'mid-token ANSI-C string');
	t.same(parse('a $\'x\' b'), ['a', 'x', 'b'], 'standalone ANSI-C string is its own word');

	t.same(parse('$\'line1\\nline2\''), ['line1\nline2'], '\\n is decoded');
	t.same(parse('$\'tab\\there\''), ['tab\there'], '\\t is decoded');
	t.same(parse('$\'\\x41\''), ['A'], '\\xHH is decoded');
	t.same(parse('$\'\\x4\''), ['\u0004'], 'a single hex digit is decoded');
	t.same(parse('$\'\\101\''), ['A'], 'octal escapes are decoded');
	t.same(parse('$\'\\u0041\''), ['A'], '\\uHHHH is decoded');
	t.same(parse('$\'\\U0001F600\''), ['\uD83D\uDE00'], '\\UHHHHHHHH is decoded, as a surrogate pair');
	t.same(parse('$\'\\U00110000\''), ['\\U00110000'], 'an out of range \\U escape is left alone');
	t.same(parse('$\'\\e\''), ['\u001B'], '\\e is ESC');
	t.same(parse('$\'\\ca\''), ['\u0001'], '\\ca is a control character');
	t.same(parse('$\'\\c?\''), ['\u007F'], '\\c? is DEL');
	t.same(parse('$\'a\\"b\''), ['a"b'], '\\" is a double quote');
	t.same(parse('$\'a\\\\b\''), ['a\\b'], 'a doubled backslash is a backslash');
	t.same(parse('$\'a\\zb\''), ['a\\zb'], 'an unrecognized escape keeps its backslash');
	t.same(parse('$\'\\xzz\''), ['\\xzz'], '\\x with no hex digits keeps its backslash');

	t.same(parse('"a$\'\\n\'b"'), ['a$\'\\n\'b'], 'not special inside double quotes');

	t.end();
});

test('ANSI-C quoting: word boundaries and edge cases', function (t) {
	t.same(parse('a$\'x\\\' y\''), ['ax\' y'], 'an escaped quote mid-word does not end the string');
	t.same(parse('x$\'a\\\'b\' | c \'z\''), ['xa\'b', { op: '|' }, 'c', 'z'], 'an operator after a mid-word ANSI-C string is an operator');
	t.same(parse('a$\'x\\\' ; y\''), ['ax\' ; y'], 'a `;` inside an ANSI-C string is not an operator');
	t.same(parse('x\\\\$\'it\\\'s\' y'), ['x\\it\'s', 'y'], 'an ANSI-C string after an escaped backslash');
	t.same(parse('$\'abc\\\''), ['$abc\\'], 'an unterminated ANSI-C string is not decoded');
	t.same(parse('$A$\'x\'', { A: 'a ' }, { splitUnquoted: true }), ['a', 'x'], 'a pending field split ends before an ANSI-C string');
	t.same(parse('a $\'\' b', {}, { splitUnquoted: true }), ['a', '', 'b'], 'an empty ANSI-C string is an empty word');
	t.same(parse('$\'a\\0b\'c'), ['ac'], 'a NUL ends the string, as in bash');
	t.same(parse('$\'\\477\''), ['?'], 'octal escapes are masked to 8 bits');
	t.same(parse('$\'\\c\\\\\''), ['\u001C'], '\\c\\\\ is one control character');
	t.same(parse('$\'a\\c\''), ['a\\c'], 'a trailing \\c keeps its backslash');
	t.same(parse('$\'a\\nb\'', {}, { escape: '^' }), ['a\nb'], 'a backslash is always the escape inside $\'...\'');

	t.end();
});

test('ANSI-C quoting stays linear on an unterminated string', function (t) {
	// an ambiguous body pattern backtracks exponentially here, so this would hang rather than fail
	var backslashes = new Array(1e5 + 1).join('\\');
	t.same(parse('$\'' + backslashes), ['$', backslashes.slice(5e4)], 'an unterminated $\' then 100000 backslashes');

	t.end();
});

test('parse: unicode whitespace is not a word separator', function (t) {
	// bash/POSIX split unquoted words on space, tab, and newline only
	t.same(parse('a\u00A0b'), ['a\u00A0b'], 'NBSP is not a separator');
	t.same(parse('a\u1680b'), ['a\u1680b'], 'ogham space mark is not a separator');
	t.same(parse('a\u2003b'), ['a\u2003b'], 'em space is not a separator');
	t.same(parse('a\u2028b'), ['a\u2028b'], 'line separator is not a separator');
	t.same(parse('a\u2029b'), ['a\u2029b'], 'paragraph separator is not a separator');
	t.same(parse('a\u202Fb'), ['a\u202Fb'], 'narrow NBSP is not a separator');
	t.same(parse('a\u205Fb'), ['a\u205Fb'], 'medium mathematical space is not a separator');
	t.same(parse('a\u3000b'), ['a\u3000b'], 'ideographic space is not a separator');
	t.same(parse('a\uFEFFb'), ['a\uFEFFb'], 'BOM is not a separator');
	t.same(parse('rm my\u3000file'), ['rm', 'my\u3000file'], 'a path keeps its ideographic space');
	t.same(parse(quote(['a\u3000b'])), ['a\u3000b'], 'quote/parse round-trips an ideographic space');
	t.same(parse('a b\tc\nd'), ['a', 'b', 'c', 'd'], 'space, tab, and newline still separate words');
	// CR/VT/FF stay separators so existing CRLF input keeps splitting
	t.same(parse('a\r\nb'), ['a', 'b'], 'CRLF still separates words');
	t.same(parse(' \u00A0a\u00A0'), ['\u00A0a\u00A0'], 'a leading ASCII space is skipped; NBSP is kept');

	t.end();
});

test('a throw while matching does not affect the next parse', function (t) {
	// `toString` throws on the second match, like a regex stack overflow on a huge string would
	var calls = 0;
	var throwsLater = {
		toString: function () {
			calls += 1;
			if (calls > 1) {
				throw new RangeError('mid-match');
			}
			return 'echo hi';
		}
	};
	t['throws'](function () { parse(throwsLater); }, RangeError, 'throws on the second match');
	t.equal(calls, 2, 'the first match succeeded');

	t.same(parse('echo hi there'), ['echo', 'hi', 'there'], 'the next parse starts at the beginning');

	t.end();
});
