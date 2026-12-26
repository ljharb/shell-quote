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
