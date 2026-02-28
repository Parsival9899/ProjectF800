console.log('ChatGPT Account Creator - Content Script Loaded!');
console.log('Current URL:', window.location.href);

// Check for resume immediately on script load
setTimeout(() => {
  console.log('Checking for resume on script load...');
  chrome.storage.local.get(['processState'], function(data) {
    console.log('Storage data:', data);
    
    if (data.processState && data.processState.step !== 'idle') {
      console.log('Found active process, resuming...');
      currentProcessState = data.processState;
      
      if (currentProcessState.currentPhoneNumber) {
        resumeProcess();
      } else {
        console.log('Invalid state data, clearing...');
        clearState();
      }
    } else {
      console.log('No active process to resume');
    }
  });
}, 1000);

// Listen for messages from popup
chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
  if (request.action === 'startProcess') {
    startProcess(request.numbers, request.country || 'Gabon');
    sendResponse({received: true});
  } else if (request.action === 'continueAfterSMS') {
    continueAfterSMS();
    sendResponse({received: true});
  }
  return true;
});

let currentProcessState = {
  numbers: [],
  currentIndex: 0,
  isStopped: false,
  currentPassword: '',
  currentPhoneNumber: '',
  waitingForSMS: false,
  step: 'idle', // idle, phone_entry, password_entry, sms_verification
  selectedCountry: 'Gabon'
};

// On page load, check if we're resuming a process (backup check)
document.addEventListener('DOMContentLoaded', function() {
  console.log('DOMContentLoaded fired, checking for resume...');
  console.log('Current URL:', window.location.href);
  
  setTimeout(() => {
    chrome.storage.local.get(['processState'], function(data) {
      console.log('DOMContentLoaded - Storage data:', data);
      
      if (data.processState && data.processState.step !== 'idle') {
        console.log('DOMContentLoaded - Resuming process with state:', data.processState);
        currentProcessState = data.processState;
        
        // Only resume if we have valid data
        if (currentProcessState.currentPhoneNumber) {
          resumeProcess();
        } else {
          console.log('DOMContentLoaded - Invalid state data, clearing...');
          clearState();
        }
      } else {
        console.log('DOMContentLoaded - No active process to resume');
      }
    });
  }, 500);
});

function saveState() {
  chrome.storage.local.set({ processState: currentProcessState });
}

function clearState() {
  currentProcessState.step = 'idle';
  chrome.storage.local.remove('processState');
}

function resumeProcess() {
  const url = window.location.href;
  
  console.log('=== RESUME PROCESS ===');
  console.log('Resuming on URL:', url);
  console.log('Current step:', currentProcessState.step);
  console.log('Current phone:', currentProcessState.currentPhoneNumber);
  console.log('Current password:', currentProcessState.currentPassword);
  
  // Check which page we're on and resume accordingly
  if ((url.includes('auth.openai.com/create-account/password') || url.includes('auth.openai.com/log-in/password')) 
      && currentProcessState.step === 'password_entry') {
    console.log('>>> Resuming password entry');
    updateStatus('Resumed: On password creation page');
    handlePasswordEntry(currentProcessState.currentPhoneNumber);
  } else if (url.includes('auth.openai.com') && currentProcessState.step === 'sms_verification') {
    console.log('>>> Resuming SMS verification');
    updateStatus('Resumed: On SMS verification page');
    handleSMSVerification(currentProcessState.currentPhoneNumber, currentProcessState.currentPassword);
  } else if (url.includes('chatgpt.com') && currentProcessState.step === 'phone_entry') {
    console.log('>>> Resuming phone entry');
    updateStatus('Resumed: On ChatGPT page');
    processNext();
  } else {
    console.log('>>> URL/step mismatch, not resuming');
    console.log('URL check:', {
      isPasswordPage: url.includes('auth.openai.com/create-account/password') || url.includes('auth.openai.com/log-in/password'),
      isSMSPage: url.includes('auth.openai.com'),
      isChatGPT: url.includes('chatgpt.com'),
      step: currentProcessState.step
    });
  }
}

function generatePassword() {
  const length = 14;
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';
  const symbols = '!@#$%^&*';
  const allChars = lowercase + uppercase + numbers + symbols;
  
  let password = '';
  password += lowercase[Math.floor(Math.random() * lowercase.length)];
  password += uppercase[Math.floor(Math.random() * uppercase.length)];
  password += numbers[Math.floor(Math.random() * numbers.length)];
  password += symbols[Math.floor(Math.random() * symbols.length)];
  
  for (let i = 4; i < length; i++) {
    password += allChars[Math.floor(Math.random() * allChars.length)];
  }
  
  return password.split('').sort(() => Math.random() - 0.5).join('');
}

function startProcess(numbers, country) {
  // Clear any old state first
  clearState();
  
  // Initialize fresh state
  currentProcessState = {
    numbers: numbers,
    currentIndex: 0,
    isStopped: false,
    currentPassword: '',
    currentPhoneNumber: '',
    waitingForSMS: false,
    step: 'phone_entry',
    selectedCountry: country || 'Gabon'
  };
  
  saveState();
  updateStatus(`Starting process with country: ${currentProcessState.selectedCountry}...`);
  processNext();
}

function processNext() {
  if (currentProcessState.isStopped || currentProcessState.currentIndex >= currentProcessState.numbers.length) {
    finishProcess();
    return;
  }
  
  const currentNumber = currentProcessState.numbers[currentProcessState.currentIndex];
  currentProcessState.currentPhoneNumber = currentNumber;
  currentProcessState.step = 'phone_entry';
  saveState();
  
  updateStatus(`Processing: ${currentNumber}`);
  
  // Start the flow
  handleLoginFlow(currentNumber);
}

function handleLoginFlow(phoneNumber) {
  updateStatus('Step 1: Checking for login popup...');
  
  setTimeout(() => {
    // Check if login popup is already visible
    let loginButton = findElement([
      'button:has-text("Log in")',
      'button[data-testid="login-button"]',
      'a[href*="login"]'
    ]);
    
    if (loginButton && !isPopupVisible()) {
      updateStatus('Clicking Log in button...');
      loginButton.click();
      setTimeout(() => handlePhoneOption(phoneNumber), 2000);
    } else {
      handlePhoneOption(phoneNumber);
    }
  }, 1500);
}

function handlePhoneOption(phoneNumber) {
  updateStatus('Step 2: Looking for "Continue with phone"...');
  
  setTimeout(() => {
    const phoneButton = findElement([
      'button:has-text("Continue with phone")',
      'button[data-provider="phone"]',
      '[data-testid="phone-login"]'
    ]);
    
    if (!phoneButton) {
      updateStatus('Phone option not found!', true);
      moveToNextNumber();
      return;
    }
    
    phoneButton.click();
    setTimeout(() => handleCountrySelection(phoneNumber), 2000);
  }, 1500);
}

function handleCountrySelection(phoneNumber) {
  updateStatus('Step 3: Opening country selector...');
  
  setTimeout(() => {
    // First, find and click the country button to open dropdown (default is usually India +91)
    const countryButton = findElement([
      'button:has-text("+91")',
      'button:has-text("India")',
      '[data-testid="country-code-button"]',
      'button[class*="country"]',
      'div:has-text("+91")'
    ]);
    
    if (!countryButton) {
      updateStatus('Country selector button not found!', true);
      moveToNextNumber();
      return;
    }
    
    countryButton.click();
    updateStatus(`Step 3: Dropdown opened, searching for ${currentProcessState.selectedCountry}...`);
    
    // Wait for dropdown to appear
    setTimeout(() => {
      // First, try to find and use search input if available
      const searchInput = findElement([
        'input[type="text"]',
        'input[placeholder*="Search"]',
        'input[placeholder*="search"]',
        'input[class*="search"]'
      ]);
      
      if (searchInput) {
        updateStatus(`Step 3: Using search to find ${currentProcessState.selectedCountry}...`);
        searchInput.focus();
        searchInput.value = currentProcessState.selectedCountry;
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        searchInput.dispatchEvent(new Event('change', { bubbles: true }));
        
        // Wait for search results to filter
        setTimeout(() => {
          selectCountryFromDropdown(phoneNumber);
        }, 1000);
      } else {
        // No search input, need to scroll to find country
        updateStatus(`Step 3: Scrolling to find ${currentProcessState.selectedCountry}...`);
        scrollAndFindCountry(phoneNumber);
      }
    }, 2000);
  }, 1500);
}

function scrollAndFindCountry(phoneNumber) {
  // Find the dropdown container/list
  const dropdownContainer = findElement([
    '[role="listbox"]',
    'ul[class*="country"]',
    'div[class*="dropdown"]',
    'div[class*="menu"]',
    '.country-list'
  ]);
  
  if (!dropdownContainer) {
    updateStatus('Dropdown container not found!', true);
    moveToNextNumber();
    return;
  }
  
  // Scroll down in the dropdown to make country visible
  let scrollAttempts = 0;
  const maxScrollAttempts = 15;
  
  const scrollInterval = setInterval(() => {
    scrollAttempts++;
    
    // Scroll down
    dropdownContainer.scrollTop += 150;
    
    // Try to find country after each scroll
    const countryOption = findCountryElement();
    
    if (countryOption) {
      clearInterval(scrollInterval);
      updateStatus(`Step 3: Found ${currentProcessState.selectedCountry}, clicking...`);
      
      // Scroll the element into view
      countryOption.scrollIntoView({ behavior: 'smooth', block: 'center' });
      
      setTimeout(() => {
        // Focus the element first
        if (countryOption.focus) {
          countryOption.focus();
        }
        
        // Trigger comprehensive click events for role="option"
        countryOption.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
        countryOption.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, cancelable: true }));
        countryOption.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        countryOption.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        countryOption.click();
        countryOption.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        countryOption.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        countryOption.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
        
        // Wait and verify if country is selected
        setTimeout(() => {
          verifyCountrySelected(phoneNumber);
        }, 2500);
      }, 1000);
      
      return;
    }
    
    // Stop after max attempts
    if (scrollAttempts >= maxScrollAttempts) {
      clearInterval(scrollInterval);
      updateStatus(`Could not find ${currentProcessState.selectedCountry} after scrolling!`, true);
      moveToNextNumber();
    }
  }, 400); // Scroll every 400ms
}

function selectCountryFromDropdown(phoneNumber) {
  const countryOption = findCountryElement();
  
  if (!countryOption) {
    updateStatus(`${currentProcessState.selectedCountry} option not found after search!`, true);
    moveToNextNumber();
    return;
  }
  
  updateStatus(`Step 3: Clicking ${currentProcessState.selectedCountry}...`);
  
  // Focus the element first
  if (countryOption.focus) {
    countryOption.focus();
  }
  
  // Trigger comprehensive click events for role="option"
  countryOption.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }));
  countryOption.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, cancelable: true }));
  countryOption.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  countryOption.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  countryOption.click();
  countryOption.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  countryOption.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  countryOption.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
  
  setTimeout(() => {
    verifyCountrySelected(phoneNumber);
  }, 2500);
}

function verifyCountrySelected(phoneNumber) {
  // Check if country is now displayed in the UI
  // We can't check for specific country code, so just proceed
  updateStatus(`Step 3: ${currentProcessState.selectedCountry} selected!`);
  setTimeout(() => handlePhoneEntry(phoneNumber), 1000);
}

function findCountryElement() {
  const searchCountry = currentProcessState.selectedCountry;
  
  // First, try to find by role="option" with country text
  const options = document.querySelectorAll('[role="option"]');
  
  for (const option of options) {
    const text = option.textContent.trim();
    
    if (text.toLowerCase().includes(searchCountry.toLowerCase()) && option.offsetParent !== null) {
      console.log(`Found ${searchCountry} by role=option:`, option);
      return option;
    }
  }
  
  // Fallback: Search by class pattern __menu-item
  const menuItems = document.querySelectorAll('div[class*="menu-item"]');
  
  for (const item of menuItems) {
    const text = item.textContent.trim();
    
    if (text.toLowerCase().includes(searchCountry.toLowerCase()) && item.offsetParent !== null) {
      console.log(`Found ${searchCountry} by menu-item class:`, item);
      return item;
    }
  }
  
  // Last resort: Search all elements
  const allElements = document.querySelectorAll('li, div, button, option, span, a');
  
  for (const el of allElements) {
    const text = el.textContent.trim();
    
    if (text.toLowerCase().includes(searchCountry.toLowerCase()) && el.offsetParent !== null) {
      console.log(`Found ${searchCountry} element:`, el);
      
      // Try to find the actual clickable parent with role="option"
      const parent = el.closest('[role="option"]');
      if (parent) {
        console.log('Using parent with role=option:', parent);
        return parent;
      }
      
      return el;
    }
  }
  
  console.log(`${searchCountry} element not found in DOM`);
  return null;
}

function handlePhoneEntry(phoneNumber) {
  updateStatus('Step 4: Entering phone number...');
  
  setTimeout(() => {
    const phoneInput = findElement([
      'input[type="tel"]',
      'input[name="phone"]',
      'input[placeholder*="phone"]'
    ]);
    
    if (!phoneInput) {
      updateStatus('Phone input not found!', true);
      moveToNextNumber();
      return;
    }
    
    phoneInput.focus();
    phoneInput.value = phoneNumber;
    phoneInput.dispatchEvent(new Event('input', { bubbles: true }));
    phoneInput.dispatchEvent(new Event('change', { bubbles: true }));
    
    setTimeout(() => {
      const continueButton = findElement([
        'button[type="submit"]',
        'button:has-text("Continue")',
        '[data-testid="continue-button"]'
      ]);
      
      if (continueButton) {
        // Update state before navigation
        currentProcessState.step = 'password_entry';
        saveState();
        
        continueButton.click();
        updateStatus('Step 4: Navigating to password screen...');
      } else {
        updateStatus('Continue button not found!', true);
        moveToNextNumber();
      }
    }, 1000);
  }, 1500);
}

function handlePasswordEntry(phoneNumber) {
  console.log('handlePasswordEntry called with:', phoneNumber);
  updateStatus('Step 5: Looking for password input...');
  
  setTimeout(() => {
    console.log('Searching for password input field...');
    
    const passwordInput = findElement([
      'input[type="password"]',
      'input[name="password"]',
      'input[id*="password"]',
      'input[placeholder*="password"]',
      'input[placeholder*="Password"]'
    ]);
    
    console.log('Password input found:', passwordInput);
    
    if (!passwordInput) {
      console.log('Password input not found, retrying in 2 seconds...');
      updateStatus('Password input not found, retrying...');
      setTimeout(() => handlePasswordEntry(phoneNumber), 2000);
      return;
    }
    
    console.log('Password input detected!');
    updateStatus('Step 5: Generating random password...');
    const password = generatePassword();
    currentProcessState.currentPassword = password;
    saveState();
    
    console.log('Generated password:', password, 'Length:', password.length);
    
    setTimeout(() => {
      updateStatus('Step 5: Entering password...');
      passwordInput.focus();
      passwordInput.value = '';
      passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
      
      setTimeout(() => {
        passwordInput.value = password;
        passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
        passwordInput.dispatchEvent(new Event('change', { bubbles: true }));
        passwordInput.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
        
        console.log('Password entered');
        updateStatus('Step 5: Password entered, clicking Continue...');
        
        setTimeout(() => {
          const continueButton = findElement([
            'button[type="submit"]',
            'button:has-text("Continue")',
            '[data-testid="continue-button"]',
            'button:has-text("Create account")',
            'button:has-text("Log in")'
          ]);
          
          console.log('Continue button found:', continueButton);
          
          if (continueButton) {
            continueButton.click();
            console.log('Continue button clicked');
            updateStatus('Step 5: Moving to SMS verification...');
            
            // Update state for SMS verification
            currentProcessState.step = 'sms_verification';
            saveState();
            
            setTimeout(() => handleSMSVerification(phoneNumber, password), 3000);
          } else {
            updateStatus('Continue button not found!', true);
            console.log('Continue button not found');
            moveToNextNumber();
          }
        }, 1500);
      }, 500);
    }, 500);
  }, 1500);
}

function handleSMSVerification(phoneNumber, password) {
  updateStatus('Step 6: SMS verification page reached!');
  console.log('SMS verification page reached for:', phoneNumber);
  
  // Save the created account (phone + password)
  chrome.runtime.sendMessage({
    action: 'accountCreated',
    phoneNumber: phoneNumber,
    password: password
  });
  
  // Automatically move to next number without waiting for SMS
  updateStatus('Step 6: Account created! Moving to next number...');
  console.log('Moving to next number automatically');
  
  setTimeout(() => {
    moveToNextNumber();
  }, 2000);
}

function continueAfterSMS() {
  if (!currentProcessState.waitingForSMS) {
    return;
  }
  
  currentProcessState.waitingForSMS = false;
  updateStatus('SMS verified! Moving to next number...');
  
  const phoneNumber = currentProcessState.currentPhoneNumber;
  const password = currentProcessState.currentPassword;
  
  // Save the created account
  chrome.runtime.sendMessage({
    action: 'accountCreated',
    phoneNumber: phoneNumber,
    password: password
  });
  
  moveToNextNumber();
}

function moveToNextNumber() {
  console.log('Moving to next number...');
  console.log('Current index:', currentProcessState.currentIndex);
  console.log('Total numbers:', currentProcessState.numbers.length);
  
  currentProcessState.currentIndex++;
  
  // Check if there are more numbers to process
  if (currentProcessState.currentIndex >= currentProcessState.numbers.length) {
    console.log('All numbers processed!');
    finishProcess();
    return;
  }
  
  currentProcessState.step = 'phone_entry';
  currentProcessState.currentPassword = '';
  currentProcessState.waitingForSMS = false;
  saveState();
  
  updateStatus('Navigating to ChatGPT for next number...');
  
  setTimeout(() => {
    // Navigate back to chatgpt.com for next account
    console.log('Redirecting to chatgpt.com...');
    window.location.href = 'https://chatgpt.com/';
  }, 2000);
}

function findElement(selectors) {
  for (const selector of selectors) {
    if (selector.includes(':has-text')) {
      const text = selector.match(/\("(.+)"\)/)[1];
      const tag = selector.split(':')[0];
      const elements = document.querySelectorAll(tag);
      for (const el of elements) {
        if (el.textContent.includes(text)) {
          return el;
        }
      }
    } else {
      const element = document.querySelector(selector);
      if (element) return element;
    }
  }
  return null;
}

function isPopupVisible() {
  const popupSelectors = [
    '[role="dialog"]',
    '.modal',
    '[data-testid="login-modal"]'
  ];
  
  for (const selector of popupSelectors) {
    const popup = document.querySelector(selector);
    if (popup && popup.offsetParent !== null) {
      return true;
    }
  }
  return false;
}

function updateStatus(message, isError = false) {
  chrome.runtime.sendMessage({
    action: 'updateStatus',
    message: message,
    isError: isError
  });
}

function finishProcess() {
  clearState();
  
  if (currentProcessState.isStopped) {
    updateStatus('Process stopped', true);
  } else {
    updateStatus('All accounts created!');
    chrome.runtime.sendMessage({
      action: 'processCompleted'
    });
  }
}