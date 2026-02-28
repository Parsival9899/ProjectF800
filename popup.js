document.addEventListener('DOMContentLoaded', function() {
  const input = document.getElementById('phoneInput');
  const countryInput = document.getElementById('countryInput');
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const closeBtn = document.getElementById('closeBtn');
  const saveAllBtn = document.getElementById('saveAllBtn');
  const removeAllBtn = document.getElementById('removeAllBtn');
  const continueAfterSMSBtn = document.getElementById('continueAfterSMSBtn');
  const smsButtonGroup = document.getElementById('smsButtonGroup');
  const status = document.getElementById('status');
  const totalCount = document.getElementById('totalCount');
  const createdCount = document.getElementById('createdCount');
  const accountsList = document.getElementById('accountsList');
  
  let numbers = [];
  let createdAccounts = [];
  let selectedCountry = 'Gabon';
  
  // Load saved data
  chrome.storage.local.get(['chatgptNumbers', 'chatgptAccounts', 'selectedCountry'], function(data) {
    if (data.chatgptNumbers) {
      numbers = data.chatgptNumbers;
      input.value = numbers.join('\n');
      updateCount('total', numbers.length);
    }
    
    if (data.chatgptAccounts) {
      createdAccounts = data.chatgptAccounts;
      updateCount('created', createdAccounts.length);
      displayAccounts();
    }
    
    if (data.selectedCountry) {
      selectedCountry = data.selectedCountry;
      countryInput.value = selectedCountry;
    }
  });
  
  // Save country when changed
  countryInput.addEventListener('change', function() {
    selectedCountry = countryInput.value.trim();
    chrome.storage.local.set({ selectedCountry: selectedCountry }, function() {
      status.textContent = `Country set to: ${selectedCountry}`;
      status.style.color = '#7f8c8d';
    });
  });
  
  // Update counter display
  function updateCount(type, count) {
    switch(type) {
      case 'total':
        totalCount.textContent = count;
        break;
      case 'created':
        createdCount.textContent = count;
        break;
    }
  }
  
  // Display created accounts
  function displayAccounts() {
    if (createdAccounts.length === 0) {
      accountsList.innerHTML = '<div style="color: #95a5a6; font-size: 11px;">No accounts created yet</div>';
      return;
    }
    
    accountsList.innerHTML = createdAccounts.map((acc, index) => `
      <div class="account-item">
        <div><strong>${index + 1}.</strong> ${acc.phoneNumber}</div>
        <div style="font-size: 10px; color: #7f8c8d;">Pass: ${acc.password}</div>
      </div>
    `).join('');
  }
  
  // Save all numbers
  saveAllBtn.addEventListener('click', function() {
    const inputNumbers = input.value.split(/\n|,/).map(n => n.trim()).filter(n => n.length > 0);
    
    if (inputNumbers.length === 0) {
      status.textContent = 'No valid numbers to save!';
      status.style.color = '#e74c3c';
      return;
    }
    
    numbers = [...new Set([...numbers, ...inputNumbers])];
    input.value = numbers.join('\n');
    
    chrome.storage.local.set({ chatgptNumbers: numbers }, function() {
      updateCount('total', numbers.length);
      status.textContent = `Saved ${inputNumbers.length} numbers!`;
      status.style.color = '#7f8c8d';
    });
  });
  
  // Remove all numbers
  removeAllBtn.addEventListener('click', function() {
    numbers = [];
    createdAccounts = [];
    
    chrome.storage.local.set({
      chatgptNumbers: [],
      chatgptAccounts: []
    }, function() {
      input.value = '';
      updateCount('total', 0);
      updateCount('created', 0);
      displayAccounts();
      status.textContent = 'All data removed!';
      status.style.color = '#7f8c8d';
    });
  });
  
  // Close button
  closeBtn.addEventListener('click', function() {
    window.close();
  });
  
  // Stop button
  stopBtn.addEventListener('click', function() {
    // Clear the process state
    chrome.storage.local.remove('processState', function() {
      status.textContent = 'Process stopped and cleared!';
      status.style.color = '#e74c3c';
      smsButtonGroup.style.display = 'none';
    });
  });
  
  // Continue after SMS button
  continueAfterSMSBtn.addEventListener('click', function() {
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
      chrome.tabs.sendMessage(tabs[0].id, {
        action: 'continueAfterSMS'
      });
      smsButtonGroup.style.display = 'none';
      status.textContent = 'Continuing...';
      status.style.color = '#7f8c8d';
    });
  });
  
  // Start button
  startBtn.addEventListener('click', function() {
    if (numbers.length === 0) {
      status.textContent = 'No numbers to process!';
      status.style.color = '#e74c3c';
      return;
    }
    
    // Validate country input
    const country = countryInput.value.trim();
    if (!country) {
      status.textContent = 'Please enter a country name!';
      status.style.color = '#e74c3c';
      return;
    }
    
    // Save country selection
    chrome.storage.local.set({ selectedCountry: country });
    
    // Filter out already used numbers
    const usedNumbers = createdAccounts.map(acc => acc.phoneNumber);
    const unusedNumbers = numbers.filter(num => !usedNumbers.includes(num));
    
    if (unusedNumbers.length === 0) {
      status.textContent = 'All numbers have been used!';
      status.style.color = '#e74c3c';
      return;
    }
    
    // Get current active tab
    chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
      if (tabs[0].url.includes('chatgpt.com') || tabs[0].url.includes('openai.com')) {
        chrome.tabs.sendMessage(tabs[0].id, {
          action: 'startProcess',
          numbers: unusedNumbers,
          country: country
        });
      } else {
        // Open ChatGPT page
        chrome.tabs.create({
          url: 'https://chatgpt.com/',
          active: true
        }, function(tab) {
          chrome.tabs.onUpdated.addListener(function listener(tabId, info) {
            if (tabId === tab.id && info.status === 'complete') {
              chrome.tabs.onUpdated.removeListener(listener);
              setTimeout(() => {
                chrome.tabs.sendMessage(tabId, {
                  action: 'startProcess',
                  numbers: unusedNumbers,
                  country: country
                });
              }, 2000);
            }
          });
        });
      }
    });
    
    status.textContent = `Starting with country: ${country}...`;
    status.style.color = '#7f8c8d';
  });
  
  // Listen for messages from content script
  chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
    if (request.action === 'updateStatus') {
      status.textContent = request.message;
      if (request.isError) {
        status.style.color = '#e74c3c';
      } else {
        status.style.color = '#7f8c8d';
      }
    } else if (request.action === 'accountCreated') {
      createdAccounts.push({
        phoneNumber: request.phoneNumber,
        password: request.password,
        createdAt: new Date().toISOString()
      });
      
      chrome.storage.local.set({
        chatgptAccounts: createdAccounts
      }, function() {
        updateCount('created', createdAccounts.length);
        displayAccounts();
        status.textContent = `Account created for ${request.phoneNumber}! Moving to next...`;
        status.style.color = '#2ecc71';
      });
    } else if (request.action === 'processCompleted') {
      status.textContent = 'All accounts created!';
      status.style.color = '#2ecc71';
    }
  });
});