'use strict';

var test = require('tape');
var parse = require('../').parse;

function getEnv() {
	return 'xxx';
}

function getEnvObj() {
	return { op: '@@' };
}

test('functional env expansion', function (t) {
	t.plan(4);

	t.same(parse('a $XYZ c', getEnv), ['a', 'xxx', 'c']);
	t.same(parse('a $XYZ c', getEnvObj), ['a', { op: '@@' }, 'c']);
	t.same(parse('a${XYZ}c', getEnvObj), ['a', { op: '@@' }, 'c']);
	t.same(parse('"a $XYZ c"', getEnvObj), ['a ', { op: '@@' }, ' c']);
});

test('splitUnquoted: an object from a functional env is never split', function (t) {
	/** @param {string} key */
	function env(key) {
		return key === 'S' ? ' p q ' : { op: 'glob', pattern: 'a b:c' };
	}
	var obj = env('X');

	t.same(parse('$X', env, { splitUnquoted: true }), [obj], 'default IFS, with whitespace in the object');
	t.same(parse('$X', env, { splitUnquoted: ':' }), [obj], 'custom IFS, with a character from the JSON');
	t.same(parse('$X', env, { splitUnquoted: '.0123456789abcdef' }), [obj], 'custom IFS, with characters from the internal token');
	t.same(parse('a${X}b', env, { splitUnquoted: true }), ['a', obj, 'b'], 'with adjacent text');
	t.same(parse('$X$X', env, { splitUnquoted: true }), [obj, obj], 'adjacent objects');
	t.same(parse('a$S$X', env, { splitUnquoted: true }), ['a', 'p', 'q', obj], 'after a string that is split');
	t.same(parse('$X$S', env, { splitUnquoted: true }), [obj, 'p', 'q'], 'before a string that is split');
	t.same(parse('"$X"', env, { splitUnquoted: true }), [obj], 'quoted');

	t.end();
});

test('functional env: an object containing any line terminator is inserted whole', function (t) {
	// `JSON.stringify` escapes `\n` and `\r`, but not U+2028 or U+2029
	['\n', '\r', '\u2028', '\u2029'].forEach(function (terminator) {
		var obj = { op: 'glob', pattern: 'a' + terminator + 'b' };
		function env() { return obj; }
		var name = escape(terminator);

		t.same(parse('$X', env), [obj], name);
		t.same(parse('a${X}b$X', env), ['a', obj, 'b', obj], name + ', with adjacent text and a second object');
	});

	t.end();
});

test('functional env: an object in a word with a glob is its own entry', function (t) {
	var obj = { op: '@@' };
	/** @param {string} key */
	function env(key) { return key === 'S' ? ' p:q ' : obj; }
	/** @param {string} pattern */
	function glob(pattern) { return { op: 'glob', pattern: pattern }; }

	t.same(parse('*$X', env), [glob('*'), obj], 'after a glob');
	t.same(parse('a${X}*', env), ['a', obj, glob('*')], 'before a glob; text without a glob is a string');
	t.same(parse('*"b $X c"?', env), [glob('*b '), obj, glob(' c?')], 'in quotes, between globs');
	t.same(parse('"$X"$X*', env), [obj, obj, glob('*')], 'adjacent objects before a glob');
	t.same(parse('*$X$S?', env, { splitUnquoted: true }), [glob('*'), obj, 'p:q', glob('?')], 'with `splitUnquoted`');
	t.same(parse('$X$S*', env, { splitUnquoted: ': ' }), [obj, 'p', 'q', glob('*')], 'with a custom IFS');
	t.same(parse('""$X""', env), [obj], 'empty quotes next to an object add nothing');

	t.end();
});
