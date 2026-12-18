import React from 'react';
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';

/**
 * The HTML shell every exported web page is rendered into (web only; the
 * Android app never sees this file). It exists to load Roboto, the app's
 * one typeface: on Android the font files are built into the app, but a
 * browser has to fetch them, and without this the web app would fall back
 * to whatever sans-serif the visitor's computer has.
 *
 * `headNodes` and `bodyNodes` are Expo's own additions — the page's styles
 * and its script tags. They must be rendered: a root HTML file that leaves
 * them out produces a page with no styling that never starts.
 */
export default function Root({ children }: { children: React.ReactNode }) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Roboto:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
        />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
