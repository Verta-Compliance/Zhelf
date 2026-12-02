import type { ReactNode } from 'react';
import { FluentProvider } from '@fluentui/react-provider';
import { webLightTheme } from '@fluentui/react-theme';
import SiteHeader from '../components/site-header';
import './globals.css';

const zhelfTheme = {
  ...webLightTheme,
  fontFamilyBase: "'Manrope', 'Avenir Next', sans-serif",
  colorBrandBackground: '#c8ec55',
  colorBrandBackgroundHover: '#b7dc44',
  colorBrandBackgroundPressed: '#9cbc35',
  colorBrandBackgroundSelected: '#edf8c8',
  colorBrandForeground1: '#1a2423',
  colorBrandForeground2: '#2d3a38',
  colorBrandForeground2Hover: '#0f1716',
  colorBrandForeground2Pressed: '#0f1716',
  colorBrandForegroundLink: '#2d3a38',
  colorBrandForegroundLinkHover: '#0f1716',
  colorBrandForegroundLinkPressed: '#0f1716',
  colorBrandStroke1: '#9cbc35',
  colorBrandStroke2: '#b7dc44',
  colorBrandStroke2Hover: '#9cbc35',
  colorBrandStroke2Pressed: '#7e9c2b',
  colorCompoundBrandBackground: '#c8ec55',
  colorCompoundBrandBackgroundHover: '#b7dc44',
  colorCompoundBrandBackgroundPressed: '#9cbc35',
  colorCompoundBrandForeground1: '#1a2423',
};

export const metadata = {
  title: 'Zhelf',
  description: 'Find something you love. Pass on something you don\'t.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <FluentProvider theme={zhelfTheme}>
          <SiteHeader />
          {children}
        </FluentProvider>
      </body>
    </html>
  );
}
