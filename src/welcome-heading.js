const React = require('react');

const welcomeHeading = 'Live\ncustom\nBooth';

function formatWelcomeHeading(text) {
  return text.split('\n').map((line, index) => {
    const content = index === 1
      ? React.createElement('span', { style: { color: 'var(--accent-text)', fontStyle: 'italic', fontWeight: 500 } }, line)
      : line;
    return React.createElement(React.Fragment, { key: index },
      index > 0 && React.createElement('br'), content);
  });
}

module.exports = { welcomeHeading, formatWelcomeHeading };
