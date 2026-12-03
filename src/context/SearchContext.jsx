import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const SearchContext = createContext({
  searchQuery: '',
  setSearchQuery: () => {},
  clearSearch: () => {},
  pagePlaceholder: '',
  setPagePlaceholder: () => {},
  isDropdownOpen: false,
  setIsDropdownOpen: () => {},
});

export function SearchProvider({ children }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [pagePlaceholder, setPagePlaceholder] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const location = useLocation();
  const { t } = useTranslation();

  // Dynamic placeholder based on current URL path
  useEffect(() => {
    const path = location.pathname;
    // Clear search on page navigation to avoid stale filters
    setSearchQuery('');
    setIsDropdownOpen(false);

    // First match wins, e.g. '/owner/passwords' before '/users'.
    const key = ['passwords', 'attendance', 'users', 'groups', 'courses', 'schedule', 'tuition', 'grades', 'chat'].find((k) =>
      path.includes(`/${k}`)
    );
    setPagePlaceholder(key ? t(`search.${key}`) : '');
  }, [location.pathname, t]);

  const updateSearchQuery = useCallback((query) => {
    setSearchQuery(query);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('educo:search', { detail: query }));
    }
  }, []);

  const clearSearch = useCallback(() => {
    setSearchQuery('');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('educo:search', { detail: '' }));
    }
  }, []);

  return (
    <SearchContext.Provider
      value={{
        searchQuery,
        setSearchQuery: updateSearchQuery,
        clearSearch,
        pagePlaceholder,
        setPagePlaceholder,
        isDropdownOpen,
        setIsDropdownOpen,
      }}
    >
      {children}
    </SearchContext.Provider>
  );
}

export function useSearch() {
  const context = useContext(SearchContext);
  if (!context) {
    return {
      searchQuery: '',
      setSearchQuery: () => {},
      clearSearch: () => {},
      pagePlaceholder: '',
      setPagePlaceholder: () => {},
      isDropdownOpen: false,
      setIsDropdownOpen: () => {},
    };
  }
  return context;
}
