'use strict';

var test = require('tape');
var parse = require('../').parse;

test('comment', function (t) {
	t.same(parse('beep #boop'), ['beep', { comment: 'boop' }]);
	t.same(parse('beep # boop'), ['beep', { comment: ' boop' }]);
	t.same(parse('beep # > boop'), ['beep', { comment: ' > boop' }]);
	t.same(parse('beep # "> boop"'), ['beep', { comment: ' "> boop"' }]);
	t.same(parse('beep "#"'), ['beep', '#']);
	t.same(parse('beep #"#"#'), ['beep', { comment: '"#"#' }]);
	t.same(parse('beep > boop # > foo'), ['beep', { op: '>' }, 'boop', { comment: ' > foo' }]);
	t.end();
});

test('a `#` inside a word does not start a comment', function (t) {
	t.same(parse('beep#boop'), ['beep#boop']);
	t.same(parse('beep#boop bop'), ['beep#boop', 'bop']);
	t.same(parse('FOO=a#b node x.js'), ['FOO=a#b', 'node', 'x.js']);
	t.same(parse('"beep"#boop'), ['beep#boop'], 'after a double-quoted part');
	t.same(parse('\'beep\'#boop'), ['beep#boop'], 'after a single-quoted part');
	t.same(parse('beep\\\\#boop'), ['beep\\#boop'], 'after an escaped backslash');
	t.same(parse('beep#boop # bop'), ['beep#boop', { comment: ' bop' }], 'a later word can still start a comment');
	t.same(parse('beep;#boop'), ['beep', { op: ';' }, { comment: 'boop' }], 'after an operator');
	t.same(parse('(beep)#boop'), [{ op: '(' }, 'beep', { op: ')' }, { comment: 'boop' }], 'after a closing parenthesis');
	t.end();
});

test('a comment ends at the end of its line (#39)', function (t) {
	t.same(parse('echo a # note\nnode x.js'), ['echo', 'a', { comment: ' note' }, 'node', 'x.js']);
	t.same(parse('# note\nnode x.js'), [{ comment: ' note' }, 'node', 'x.js'], 'at the start of the input');
	t.same(parse('#\na'), [{ comment: '' }, 'a'], 'an empty comment');
	t.same(parse('# a\n# b\nc # d\n'), [{ comment: ' a' }, { comment: ' b' }, 'c', { comment: ' d' }], 'multiple comments');
	t.same(parse('a # b\\\nc'), ['a', { comment: ' b\\' }, 'c'], 'a backslash does not continue a comment');
	t.same(parse('a # b\r\nc'), ['a', { comment: ' b\r' }, 'c'], 'only a newline ends a comment');
	t.same(parse('a # b\n; c'), ['a', { comment: ' b' }, { op: ';' }, 'c'], 'operators after the comment are parsed');
	t.end();
});

test('quotes and variables inside a comment are inert', function (t) {
	t.same(parse('# don\'t\necho \'a b\''), [{ comment: ' don\'t' }, 'echo', 'a b'], 'an unbalanced single quote');
	t.same(parse('a #"b\nc" d'), ['a', { comment: '"b' }, 'c', 'd'], 'a double quote does not extend a comment');
	t.same(parse('a # ${\n$X', { X: 'x' }), ['a', { comment: ' ${' }, 'x'], 'a malformed substitution does not throw');
	t.same(parse('"a\n# b" c'), ['a\n# b', 'c'], 'a line starting with `#` inside quotes is not a comment');
	t.end();
});
